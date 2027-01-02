# kt-tech.blog

Notion で書いた記事を、Next.js 16 を OpenNext でビルドし、Cloudflare Workers から配信している技術ブログ。

**https://kt-tech.blog**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img src="docs/architecture.png" alt="構成図: 読者のリクエストは Worker の手前のキャッシュ（Workers Caching）に届き、ミス時だけ Cloudflare Workers 上の Next.js 16（OpenNext でビルド）が Notion REST API から記事を取得して描画する。「参考になった」の件数は Worker から D1 バインディング経由で Cloudflare D1 に読み書きし、押されたときは Turnstile の siteverify でトークンを検証する。アイキャッチ画像は Cloudflare R2 から配信され、Gemini で生成して R2 に置く。GitHub Actions がビルド・デプロイ・キャッシュのパージとウォームを行う。D1 と Turnstile はローカルの Terraform で管理し（state は R2）、Terraform に渡す API トークンは 1Password から op run で受け取る。アクセス解析は Google Analytics" width="100%">
</picture>

## 仕組み

| 流れ | 内容 |
|---|---|
| 配信 | 読者のリクエストはまず Worker の手前のキャッシュ（Workers Caching）に届く。5 分より古いページは、いったんそのまま返し、裏で描き直す（7 日まで。`worker/index.js`）。見た目を作るコードが変わったデプロイのあとだけ、全拠点のページを 1 回消す（`worker/deployed.js`） |
| 完成したページの置き場 | 記事のページは Cloudflare R2 にも置く。近くの拠点のキャッシュに無いときは、描かずに R2 のページを返し、1 時間より古ければ裏で描き直す（`worker/pageStore.js`）。Notion で直した記事は、15 分ごとの定期実行が R2 とキャッシュの両方を入れ替える（`worker/refresh.js`） |
| 描画 | R2 にも無いときと、古くなったページを描き直すときだけ、Cloudflare Workers 上の Next.js 16（OpenNext でビルド）が Notion REST API を叩いてページを組み立てる |
| 執筆 | 記事は Notion のデータベースに書く。`Status` が `Published` のものだけ公開される |
| 画像 | アイキャッチは Gemini で生成 → WebP に変換 → Cloudflare R2 に置いて直接配信。Notion にアップロードした本文画像は署名 URL が 1 時間で切れるので、`/api/notion-image/[blockId]` 経由で都度取り直す |
| 「参考になった」 | 記事の HTML はキャッシュに置いたまま、件数だけをブラウザから `/api/reactions/[slug]` に取りに行く。件数は Cloudflare D1 に持ち、GET は Worker の Cache API で 60 秒キャッシュする（Pages で配信していたころ、`/api/` の応答が CDN に載らなかったため。#570）。押したとき（POST）は Turnstile のトークンをサーバー側で検証してから加算する |
| デプロイ | `main` への push で GitHub Actions がビルド → デプロイ → キャッシュの全パージ → 全記事ウォームまで行う |
| インフラ | D1 と Turnstile のウィジェットは Terraform（`infra/`）で管理する。秘密情報はローカルでは 1Password、CI では GitHub Secrets に置く |

## 技術スタック

| レイヤー | 技術 |
|---|---|
| フレームワーク | Next.js 16 (App Router) |
| 言語 / UI | TypeScript, React 19, Tailwind CSS 4, shadcn/ui |
| CMS | Notion REST API（`libs/notion.ts` で直接 `fetch`。SDK は使っていない） |
| 本文レンダリング | markdown-it, highlight.js, KaTeX, Mermaid |
| ホスティング | Cloudflare Workers（[OpenNext](https://opennext.js.org/cloudflare) の `@opennextjs/cloudflare`） |
| キャッシュ | Workers Caching（鮮度は `Cloudflare-CDN-Cache-Control`） |
| 画像 | Cloudflare R2 (WebP), Gemini（アイキャッチ生成） |
| DB | Cloudflare D1（「参考になった」の件数のみ） |
| bot 対策 | Cloudflare Turnstile |
| IaC | Terraform（D1・Turnstile。state は R2） |
| 秘密情報 | 1Password CLI（`op run`）、GitHub Secrets、Worker の Secret |
| CI/CD | GitHub Actions |
| 分析 | Google Analytics |
| OGP | アイキャッチに記事タイトルを重ねた JPEG。デプロイのときは GitHub Actions の Chrome、デプロイのあとに公開した記事は Worker の 15 分ごとの定期実行（`worker/ogImages.js`、Cloudflare Browser Run）で作り、R2 に置く |

## 主な機能

**記事**
- Notion ブロックを Markdown 経由で HTML に変換（書き方の対応表は [claude.md](claude.md#本文の書き方notion-ブロックの扱い)）
- コードブロック: ファイル名、行ハイライト、diff 表示、Copy ボタン、ライト/ダーク対応のハイライト
- Callout、脚注、数式 (KaTeX)、Mermaid、YouTube などの埋め込み、リンクカード
- 目次、読了プログレスバー、前後の記事、関連記事、シリーズ（連載）ナビゲーション
- 「この記事でわかること」・対象読者・更新履歴の表示（Notion のプロパティから）
- 「参考になった」ボタン（件数は D1、bot 判定は Turnstile）

**サイト**
- カテゴリ / タグ / アーカイブ / シリーズ一覧、全文検索（ハイライト付き）
- ブックマーク・読書統計（ブラウザのローカルに保存）
- ライト/ダークモード、スケルトンローディング、画像 lightbox

**配信・SEO**
- RSS (`/feed.xml`)、サイトマップ (`sitemap.ts`)、`robots.ts`、アドレスバー検索用の `opensearch.xml`
- 記事タイトル入りの OGP 画像を自動で作る
- AI ツール向けの `/llms.txt`（記事一覧から自動生成）と記事の Markdown 版 (`/blogs/{slug}/md`)、PWA (`manifest.json`)

## 開発

Node.js 22 を使う（CI と同じ）。

```bash
npm install --legacy-peer-deps
npm run dev:op                     # → http://localhost:3000（1Password から環境変数を渡す）
# .env.local を使う場合は npm run dev（下の「環境変数」を参照）
```

### 本番と同じ状態で確認する

```bash
npm run preview:op   # → http://localhost:8788（.env.local を使う場合は npm run preview）
```

**`npm run start` は本番の再現にならない。** `next start` は Node.js サーバーとして動くが、
本番は Cloudflare Workers（`@opennextjs/cloudflare` が生成する Worker）で動いており、
CSS のバンドル結果もページごとの読み込みも別物になる。実際 `next start` では

- 記事ページに layout の CSS が読み込まれず、`--font-noto-sans-jp` が未定義になる
- ソースを変えてビルドし直しても、古い出力を返し続けることがある

といった食い違いが出る。フォントや画像 URL のように「本番でどう配信されるか」が
問われる変更は、必ず `npm run preview` で確認すること。

`preview` は次の3つをまとめて実行する。

| | 内容 |
|---|---|
| `preview:env` | `.env.local` と（`preview:op` のときは）1Password の値から `.dev.vars` を作る。wrangler は `.env.local` も環境変数も読まないので、無いと全ページ 503。`.dev.vars` は平文なので、使い終わったら消してよい |
| `cf:build` | `opennextjs-cloudflare build` で本番と同じビルド（`.open-next/` に出る） |
| `preview:serve` | `opennextjs-cloudflare preview`。wrangler.jsonc の設定（D1 はローカル）で Worker を起動する |

### コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev:op` | 開発サーバー（1Password から環境変数を渡す） |
| `npm run dev` | 開発サーバー（`.env.local` を読む） |
| `npm run lint` | ESLint |
| `npm run preview:op` | 本番と同じビルドをローカルで起動（1Password） |
| `npm run preview` | 同上（`.env.local`） |
| `npm run cf:build` | Cloudflare Workers 用ビルド |
| `npm run db:migrate:local` | ローカルの D1 にスキーマを適用 |
| `op run --env-file=.env.op -- node scripts/generate-eyecatch.mjs` | アイキャッチ未設定の記事に画像を生成（`--dry-run` で対象確認のみ） |
| `op run --env-file=.env.op -- node scripts/lint-content.mjs` | Notion の記事を品質チェック |

## デプロイ

`main` に push（マージ）すると [`deploy.yml`](.github/workflows/deploy.yml) が走る。手動なら:

```bash
gh workflow run deploy.yml
```

1. `opennextjs-cloudflare build` でビルド
2. `opennextjs-cloudflare deploy` で Cloudflare Workers にデプロイ（実行時に使う秘密の値も GitHub Secrets から Worker の Secret に入れる）
3. ゾーンのキャッシュ（画像など）を全パージする。Worker の応答のキャッシュ（Workers Caching）はゾーンのパージでは消えない
4. トップ・一覧・公開中の全記事を開き、R2 の記事ページと、GitHub Actions に近い拠点のページを描き直す。見た目を作るコードが変わっていれば、そのあとの定期実行が全拠点の古いページを消す（#818）
5. 検索エンジンにサイトマップを通知

PR では [`pr-check.yml`](.github/workflows/pr-check.yml) が lint とビルドを確認する。

> [!NOTE]
> Notion での編集は、デプロイしなくても反映される。
> Worker の記事キャッシュ（一覧 5 分、本文 15 分）が切れたあとに誰かがページを開くと、裏で描き直し、その次に開いた人から新しいページになる。
> 描き直しは拠点ごとに起きる。しばらく開かれていないページは、最初の 1 回だけ前の内容が出る（#768）。
> デプロイから 5〜25 分は、前のページが出ることがある（`worker/deployed.js` が古いページを消すまで。#818）。
> 5 分以内に開かれたページは、5 分たってから描き直される。
> 記事キャッシュのキーにはビルドごとの ID が入るので、デプロイ後の描き直しでは編集後の本文を読む。
>
> 「見つかりません」のページだけはステータスを 404、キャッシュを 60 秒にしている（`worker/index.js`、#730）。
> 公開前の記事の URL を開いても、公開に切り替えてから 1 分ほど待てば見られる（記事一覧のキャッシュが古いと最大 5 分）。

## 記事の画像

記事の画像は R2（`https://img.kt-tech.blog/`）に置く。`r2-uploads/` の下に R2 と同じパスでファイルを入れて `main` にマージすると、[`upload-r2.yml`](.github/workflows/upload-r2.yml) が R2 に上げ、URL が 200 で返るかまで確かめる（#728）。

```text
r2-uploads/images/posts/<slug>/<ファイル名>.webp
→ https://img.kt-tech.blog/images/posts/<slug>/<ファイル名>.webp
```

認証はデプロイと同じ `CLOUDFLARE_API_TOKEN` を使うので、ローカルの 1Password は要らない。

## 環境変数

ローカルの秘密情報は 1Password（保管庫 `Private` / アイテム `[Private] kt-tech.blog 認証情報`（ID `a2lul7aruumpg63hnrzzrkqlhi`。参照は名前の変更に強いよう ID で書く））に置いている。
[`.env.op`](.env.op) に `KEY=op://Private/a2lul7aruumpg63hnrzzrkqlhi/KEY` 形式の参照だけを並べてあり
（値は入っていないのでコミットしてある）、`op run --env-file=.env.op -- <コマンド>` で
実行中のプロセスにだけ値が渡る。`dev:op` / `preview:op` はこれを包んだもの。
Terraform 用の参照は [`infra/.env.op`](infra/.env.op) に分けてある。

`.env.local` に書いても動く（`npm run dev` などはこれを読む）。両方ある場合は `op run` で
渡した値が優先される。`dev` を `op run` に置き換えずに `dev:op` を足したのは、1Password を
使わない環境（CI や別のマシン）でも今までどおり `npm run dev` で動くようにするため。

アプリが使う値（GitHub Secrets に設定する。deploy.yml がビルドに渡し、秘密の値は Worker の Secret に入れる）:

```env
NOTION_API_KEY=          # Notion インテグレーションのトークン
NOTION_DATABASE_ID=      # 記事データベースの ID
NEXT_PUBLIC_GA_ID=       # Google Analytics
SITE_URL=https://kt-tech.blog
```

<details>
<summary>CI 用・アイキャッチ生成用</summary>

GitHub Secrets のみ:

```env
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_ZONE_ID=      # キャッシュパージ用
```

アイキャッチ生成スクリプト用（ローカルのみ。`.env.op` に入っている）:

```env
GEMINI_API_KEY=
R2_ENDPOINT=
R2_ACCESS_KEY=
R2_SECRET_KEY=
NEXT_PUBLIC_BUCKET_NAME=
NEXT_PUBLIC_R2_BUCKET_URL=
```

</details>

<details>
<summary>「参考になった」ボタン（D1 + Turnstile）</summary>

```env
NEXT_PUBLIC_TURNSTILE_SITE_KEY=   # ビルド時に埋まる。GitHub Secrets にも置く。未設定ならボタンを出さない
TURNSTILE_SECRET_KEY=             # Worker の Secret（GitHub Secrets に置けばデプロイで入る）
```

件数は D1（`kt-tech-blog-reactions`、バインディング名 `DB`。wrangler.jsonc に書いてある）に持つ。
`NOTION_API_KEY` と `TURNSTILE_SECRET_KEY` は Worker の Secret（暗号化）として置いている。
ローカルでは `npm run db:migrate:local` のあと `npm run dev` で、ローカルの D1 につながる。
詳しくは [claude.md](claude.md#参考になったd1の運用)。

</details>

## Notion データベース

`Title` と `Status` 以外は空でも表示できる。プロパティの一覧と本文の書き方は [claude.md](claude.md#notion-のデータベースプロパティ) にまとめてある。

## インフラ

Cloudflare のリソースのうち、D1 と Turnstile のウィジェットは [`infra/`](infra/) の Terraform で管理している。

| リソース | 管理方法 |
|---|---|
| D1 `kt-tech-blog-reactions`、Turnstile ウィジェット | Terraform（`infra/main.tf`） |
| D1 のテーブル | `migrations/*.sql` を wrangler で流す |
| Worker（バインディング・Workers Caching） | `wrangler.jsonc`（秘密の値は deploy.yml が入れる） |
| 記事ページの置き場（R2 `kt-tech-blog-pages`） | 手で作成。中身は Worker が書くので、消えても作り直される |
| Cache Rule、アイキャッチ用の R2 バケットなど | ダッシュボード（未移行）。Cache Rule は Worker の応答には効かない |

- state は非公開の R2 バケット `kt-tech-blog-tfstate` に置く。Turnstile のシークレットが平文で入るので、公開アクセスや独自ドメインは付けない
- 秘密の値を Terraform で持たないのは、持つと `NOTION_API_KEY` などがすべて state に入るため（詳しくは `infra/main.tf` の冒頭）
- `infra/tf.sh` が 1Password から API トークンを受け取って Terraform を動かす。R2 の S3 互換キーも同じトークンから導出するので、別に持たない

```bash
cd infra
./tf.sh plan
./tf.sh apply
```

準備と apply 後の手順は [infra/README.md](infra/README.md) を参照。

## セキュリティ

| 対象 | 対策 |
|---|---|
| 「参考になった」の連打・bot | Turnstile のトークンをサーバー側で siteverify に投げて検証する。あわせて Origin が自サイトか、記事が公開中か（Notion で確認）を見てから加算する |
| 本文の生 HTML | CSP で、許可した配信元のほかからのスクリプト・通信・iframe を止める（`next.config.js`）。止まったものは `/api/csp-report` に届く。`X-Frame-Options: DENY` なども付けている |
| 秘密情報 | ローカルは 1Password から `op run` で実行中のプロセスにだけ渡す。CI は GitHub Secrets、Worker は Secret（deploy.yml が入れる）。リポジトリには参照（`.env.op`）しか置かない |
| 費用 | Cloudflare の Budget alerts で、請求期間内の従量課金（月額の基本料は含まない）が $10 を超えたらメールで通知する。通知だけで利用は止まらない |

## ディレクトリ構成

```
src/app/           App Router（記事・一覧・検索・OGP・RSS・sitemap、api/reactions）
src/components/    UI コンポーネント（Reaction/ が「参考になった」ボタン）
libs/              Notion REST API クライアント（notion.ts）と記事キャッシュ（notionCache.ts）
styles/            記事本文とコードハイライトの CSS
scripts/           アイキャッチ生成、コンテンツ lint、preview 用の補助
migrations/        D1 のスキーマ（wrangler d1 migrations で流す）
infra/             Terraform（D1・Turnstile）と、1Password 経由で動かす tf.sh
docs/              構成図（architecture.html が元データ）
.github/workflows/ デプロイと PR チェック
public/            静的ファイル、manifest.json、opensearch.xml
.env.op            1Password の参照だけを並べたファイル（値は入っていない）
wrangler.jsonc     Worker の設定（D1 のバインディングなど）。next dev と preview も読む
open-next.config.ts OpenNext の設定
env.d.ts           CloudflareEnv（D1 バインディングなど）の型
```

## 開発時の制約

- Notion から読むルートには `export const dynamic = 'force-dynamic'` を付ける（付けないとビルド時の内容が焼き込まれる）
- ISR (`revalidate`) と `generateStaticParams` は使わない。鮮度は Workers Caching（`worker/index.js`）で決める
- Workers 上で動くので、`fs` などファイルシステムに依存する Node.js API は使えない
- `runtime = 'edge'` は OpenNext が対応していないので付けない
- 外部画像のドメインは `next.config.js` の `remotePatterns` に追加する

詳しくは [claude.md](claude.md) を参照。

## 構成図の更新

`docs/architecture.html` をブラウザで開き、`.canvas` 要素をライト / ダーク（`<html data-theme="dark">`）それぞれでスクリーンショットして `docs/architecture.png` / `docs/architecture-dark.png` を差し替える。図のスタイルは [stack-diagram](https://github.com/caru-ini/stack-diagram) のテンプレートを使っている。

PNG は `.canvas` の2倍の解像度（今は 1020×800 なので 2040×1600）で撮る。キャンバスの大きさを変えるときは、`.canvas` と `svg.edges` の width/height と `viewBox` の3か所をそろえる。

## Author

**Koki** — [@tech_koki](https://x.com/tech_koki) / [GitHub](https://github.com/j19015)
