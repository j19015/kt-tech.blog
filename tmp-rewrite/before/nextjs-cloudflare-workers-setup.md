# 【設定・環境構築】Next.js × Cloudflare Workers の本番環境を一から構築する

- URL: https://kt-tech.blog/blogs/nextjs-cloudflare-workers-setup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-15
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Next.js, Cloudflare

## この記事でわかること

- dev と prod で何を分け、何を共通にするかの判断
- Cloudflare API トークンを用途別に 3 種類作る理由と、R2 トークンの 2 種類の違い
- GitHub Environments でブランチごとにシークレットを切り替える設定
- 依存関係を考えた、本番デプロイまでの作業順序（3 フェーズ 15 ステップ）

## 前提

Next.js（App Router）+ Cloudflare Workers（OpenNext）の構成で、dev 環境がすでに稼働していること。Terraform CLI と GitHub Actions の CI/CD が入っていること。

> **メモ**
>
> dev環境が整っている Next.js + Cloudflare Workers プロジェクトに、本番(prod)環境を新しく作ったときの手順をまとめました。Terraform、Prisma Postgres、GitHub Actions での環境別デプロイとか、実際に使っている構成をそのまま書いています。

## はじめに

開発環境(dev)で動いている Next.js アプリを本番にデプロイするのって、コードを push するだけでは済まないんですよね。データベース、ストレージ、認証、決済とか、各サービスのリソースを本番用に新しく作って、ちゃんと分けておく必要があります。

この記事では、Cloudflare Workers 上で動く Next.js アプリの本番環境を一から作ったときの手順と、どう判断したかをまとめておきます。

## 技術スタック

| サービス | 用途 |
| --- | --- |
| Cloudflare Workers | サーバーレスランタイム (Next.js) |
| Cloudflare R2 | ファイルストレージ (S3互換) |
| Prisma Postgres | データベース (Accelerate経由) |
| Stripe | 決済・サブスクリプション |
| Resend | トランザクションメール |
| Google OAuth | ソーシャルログイン |
| GitHub Actions | CI/CD |
| Terraform | インフラ管理 |

---

## 1. 環境分離の設計方針

### リソース分離の原則

本番環境は<strong>全リソースを完全に分ける</strong>方針にしました。

| リソース | dev | prod |
| --- | --- | --- |
| Cloudflare アカウント | 共通 | 共通 |
| Worker 名 | `app-dev` | `app` |
| R2 バケット | `app-dev` | `app-prod` |
| データベース | 開発用 DB | 本番用 DB |
| Stripe | テストモード | ライブモード |
| API キー各種 | dev 用 | prod 用 |

> **Tips**
>
> Cloudflare アカウント自体は共通で OK です。アカウントを分けるメリットはほぼないので、リソース名（Worker 名、バケット名）で分ければ十分だと思います。

### API キーも分離する理由

- レート制限を環境ごとに独立させる
- 本番の障害が dev 環境に波及しない
- 万が一漏れたときの影響範囲を小さくできる

---

## 2. Cloudflare API トークンの設計

Cloudflare では<strong>用途ごとに3種類のトークン</strong>を使い分けています。

### トークン構成

| 用途 | トークン名例 | 権限 | 設定先 |
| --- | --- | --- | --- |
| Terraform (IaC) | `prod-infra` | Workers R2 Storage: 編集 | `terraform.tfvars` |
| wrangler deploy (CI/CD) | `ci-deploy` | Workers 全般 (Edit Cloudflare Workers テンプレート) | GitHub Secrets |
| R2 S3互換 (アプリ) | `prod-r2` | Object Read &amp; Write | GitHub Secrets |

### R2 トークンの種類に注意

R2 の API トークン管理画面には、実は2種類あります(地味に紛らわしい)。

- <strong>アカウント API トークン</strong> — 組織に紐づく。組織を離れても有効。<strong>本番推奨</strong>
- <strong>ユーザー API トークン</strong> — 個人に紐づく。組織を離れると無効化

> **注意**
>
> 本番環境では必ず<strong>アカウント API トークン</strong>で作りましょう。ユーザー API トークンは個人に紐づくので、チームを抜けたタイミングでサービスが止まる、みたいなことが起こり得ます。

---

## 3. Terraform で R2 バケットを作成

### ディレクトリ構成

```text
terraform/
├── environments/
│   ├── dev/
│   │   ├── main.tf
│   │   ├── variables.tf
│   │   └── terraform.tfvars
│   └── prod/
│       ├── main.tf
│       ├── variables.tf
│       └── terraform.tfvars
└── modules/
    ├── r2/          # R2バケット + CORS設定
    └── worker/      # Worker Cronトリガー
```

### prod/main.tf の構成

```hcl
module "r2" {
  source = "../../modules/r2"

  account_id  = var.cloudflare_account_id
  bucket_name = "app-prod"
  allowed_origins = [
    "https://example.com",  # 本番ドメインのみ
  ]
}

module "worker" {
  source = "../../modules/worker"

  account_id  = var.cloudflare_account_id
  worker_name = "app"
  cron_schedules = ["0 15 * * *"]  # JST 0:00
}
```

### R2 だけ先行作成

Worker Cron トリガーは Worker が既にある前提なので、初回は R2 だけ先に作ります。

```bash
cd terraform/environments/prod
terraform init
terraform plan -target=module.r2
terraform apply -target=module.r2
```

> **Tips**
>
> Worker Cron トリガーは、wrangler deploy で Worker ができたあとに `terraform apply`（target 指定なし）で足します。

---

## 4. Prisma Postgres の環境別構成

### 同一プロジェクト内で DB を分離

Prisma Console では、1つのプロジェクトの中に複数のデータベースを作れます。なので新しくプロジェクトを作らなくて大丈夫です。

```text
プロジェクト: my-app
├── Development  ← dev環境用（既存）
└── Production   ← prod環境用（新規作成）
```

### 作成手順

1. Prisma Console でプロジェクトを開く
1. 左サイドバーの DATABASES の `+` ボタンをクリック
1. 名前: `Production`、リージョン: Asia Pacific (Tokyo)
1. 2つの接続 URL を取得

| URL 種類 | 形式 | 用途 |
| --- | --- | --- |
| DATABASE_URL | `prisma+postgres://accelerate.prisma-data.net/?api_key=...` | アプリからの接続（Accelerate 経由） |
| DIRECT_URL | `postgresql://...@db.prisma.io:5432/postgres` | マイグレーション実行用（直接接続） |

---

## 5. GitHub Secrets の環境別管理

### GitHub Environments の活用

GitHub Actions の `environment` 機能を使って、環境ごとにシークレットを分けます。

```yaml
# deploy.yml
jobs:
  deploy:
    environment: ${{ github.ref == 'refs/heads/main' && 'prod' || 'dev' }}
```

こうしておくと、下記のように切り替わります。

- `main` ブランチ → `prod` 環境のシークレットを使用
- `develop` ブランチ → `dev` 環境のシークレットを使用

### CLI で一括登録

```bash
# 環境別にシークレットを登録
# 値を引数で渡さない（シェル履歴に残るため）。標準入力かパイプで渡す。
openssl rand -base64 32 | gh secret set AUTH_SECRET --env prod
openssl rand -hex 32    | gh secret set CRON_SECRET --env prod

# 手で入力するものは引数なしで実行し、プロンプトに貼る
gh secret set DATABASE_URL --env prod
```

### 必要なシークレット一覧

| カテゴリ | シークレット名 | 取得元 |
| --- | --- | --- |
| Database | DATABASE_URL | Prisma Console |
| Database | DIRECT_URL | Prisma Console |
| Auth | AUTH_SECRET | openssl で生成 |
| Auth | AUTH_GOOGLE_ID | Google Cloud Console |
| Auth | AUTH_GOOGLE_SECRET | Google Cloud Console |
| Auth | NEXTAUTH_URL | 固定値 (本番URL) |
| AI/LLM | OPENAI_API_KEY | OpenAI Dashboard |
| AI/LLM | GEMINI_API_KEY | Google AI Studio |
| AI/TTS | AIVIS_API_KEY | Aivis Cloud |
| Email | RESEND_API_KEY | Resend Dashboard |
| Cloudflare | CLOUDFLARE_API_TOKEN | Cloudflare API Tokens |
| Cloudflare | CLOUDFLARE_ACCOUNT_ID | Cloudflare Dashboard |
| Storage | R2_ENDPOINT | 固定値 |
| Storage | R2_ACCESS_KEY_ID | R2 API Tokens |
| Storage | R2_SECRET_ACCESS_KEY | R2 API Tokens |
| Storage | R2_BUCKET_NAME | 固定値 |
| Payment | STRIPE_SECRET_KEY | Stripe Dashboard |
| Payment | STRIPE_PUBLISHABLE_KEY | Stripe Dashboard |
| Payment | STRIPE_WEBHOOK_SECRET | Stripe Webhooks |
| Payment | STRIPE_PRICE_ID | Stripe Products |
| Cron | CRON_SECRET | openssl で生成 |

---

## 6. Stripe 本番モードの注意点

Stripe の Live モードを有効にするには、<strong>ビジネスオンボーディング</strong>を済ませる必要があります。

### 必要な情報

- 事業形態・個人情報
- ビジネスのウェブサイト（<strong>表示可能で公開されていること</strong>）
- 銀行口座情報
- 2段階認証設定

> **注意**
>
> ウェブサイトに実際にアクセスできないといけないので、<strong>先にアプリをデプロイしてから Stripe を設定</strong>する流れになります。Stripe 以外のシークレットで一旦デプロイして、決済はあとから有効にする順番です(ちょっと鶏と卵っぽい)。

---

## 7. 正しい作業順序

各サービスの依存関係を考えると、下記の順番がいいと思います。

### Phase 1: リソース作成

```text
1. Cloudflare API トークン作成 (Terraform用 + wrangler用 + R2用)
2. Terraform apply → R2 バケット作成
3. Prisma Console → 本番 DB 作成
4. Google Cloud Console → OAuth クライアント作成
5. 各サービス → API キー作成 (OpenAI, Gemini, Aivis, Resend)
```

### Phase 2: デプロイ準備

```text
6. AUTH_SECRET, CRON_SECRET を生成
7. GitHub Secrets に全シークレットを登録 (Stripe除く)
8. Worker 名の環境別切り替え対応
```

### Phase 3: デプロイ &amp; 後続設定

```text
9.  main ブランチに push → prod デプロイ
10. Cloudflare → カスタムドメイン設定
11. Stripe → ビジネスオンボーディング完了
12. Stripe → Product/Price/Webhook 設定
13. GitHub Secrets に Stripe シークレット追加
14. 再デプロイ
15. Terraform apply → Worker Cron トリガー追加
```

---

## Tips

> **Tips**
>
> `terraform.tfvars` には機密情報が入るので、`.gitignore` に入れて絶対にコミットしないでください。

> **Tips**
>
> `openssl rand -base64 32` で作るシークレットは、環境ごとに別の値にしましょう。同じ値を使い回すとセッションハイジャックされるリスクがあります。

> **Tips**
>
> Stripe の本番設定を後回しにするなら、Stripe 関連の環境変数が無くてもアプリが落ちないようにガードを入れておくと安心です。

> **Tips**
>
> GitHub Secrets の値は CLI でも見られないので、パスワードマネージャーとかに別でバックアップしておくといいです。

---

## 8. デプロイ時のトラブルシューティング

初回の本番デプロイでは、開発環境では起きなかった問題がいくつか出ました...。

### pgvector 拡張の未インストール

`prisma db push` で `ERROR: type "vector" does not exist` エラーが出ました。新しい DB に pgvector 拡張が入っていなかったのが原因です。

```bash
psql '[DIRECT_URL]' -c 'CREATE EXTENSION IF NOT EXISTS vector;'
```

### prisma db push の --accept-data-loss

新しい DB にスキーマを push すると、「データが消えるかも」という警告で止まります。初回だけローカルから手で実行して、CI のコマンドはそのままにしました。

```bash
DIRECT_URL='[接続文字列]' bunx prisma db push --accept-data-loss
```

> **重要**
>
> `--accept-data-loss` を CI に入れっぱなしにするのは危ないです。運用中のデータが消えるかもしれないので、初回セットアップのときだけ手で実行してください。

### Stripe 環境変数未設定によるビルドエラー

Stripe の初期化コードが環境変数を必須にしているので、未設定だとビルドが落ちます。一旦ダミー値でビルドを通して、Stripe の本番設定が終わったら差し替えます。

---

## 9. カスタムドメインの設定

Cloudflare Workers のカスタムドメインは API で設定できます。ダッシュボードに行かなくていいのは地味に楽です。

```bash
curl -X PUT \
  "https://api.cloudflare.com/client/v4/accounts/[ACCOUNT_ID]/workers/domains" \
  -H "Authorization: Bearer [API_TOKEN]" \
  -H "Content-Type: application/json" \
  -d '{"hostname":"example.com","service":"worker-name","environment":"production"}'
```

- SSL 証明書は自動発行される
- DNS が Cloudflare で管理されていれば即時反映

---

## まとめ

- <strong>リソースは完全分離</strong>が原則。Cloudflare アカウントだけ共通、それ以外は全て環境別
- <strong>API トークンは用途別</strong>に作成。Terraform 用、CI/CD 用、アプリ用で分ける
- <strong>Terraform の部分適用</strong> (`-target`) で依存関係のないリソースから作成できる
- <strong>GitHub Environments</strong> で環境別シークレット管理。ブランチ名で自動切替
- <strong>Stripe はデプロイ後</strong>に設定。ウェブサイトの公開が前提条件
- <strong>作業の順番が大事</strong>。依存関係を先に把握しておくと手戻りが減る
- <strong>初回デプロイは手動ステップが必要</strong>。pgvector 拡張のインストール、prisma db push --accept-data-loss
- <strong>Stripe は段階的に有効化</strong>。ダミー値でビルドを通し、オンボーディング後に差し替え
- <strong>カスタムドメインは API で設定できる</strong>。Cloudflare Dashboard に行かなくていい

## 参考リンク

- [Cloudflare: R2 の API トークン](<https://developers.cloudflare.com/r2/api/tokens/>)
- [GitHub Actions: Environments](<https://docs.github.com/actions/deployment/targeting-different-environments/using-environments-for-deployment>)
- [本番デプロイで遭遇した問題と解決策まとめ（別記事）](<https://kt-tech.blog/blogs/production-deploy-troubleshooting>)
- [GitHub Actions で Cloudflare Workers への CI/CD パイプラインを構築する（別記事）](<https://kt-tech.blog/blogs/github-actions-cloudflare-cicd>)
