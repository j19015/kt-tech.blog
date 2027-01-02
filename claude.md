# Claude.md - kt-tech.blog

## プロジェクト概要

kt-tech.blogは、Next.js 16とTypeScriptで構築された技術ブログサイトです。**Notion API**（REST直接fetch）をヘッドレスCMSとして使用し、**Cloudflare Workers**（OpenNext）にデプロイしています。Workers Caching で配信。

## 技術スタック

### フロントエンド
- **Next.js 16.5** (App Router)
- **React 19.3**
- **TypeScript 6.0**
- **Tailwind CSS 4.3**

### コンテンツ管理
- **Notion REST API** — ヘッドレスCMS（`libs/notion.ts`で直接fetch、SDKは未使用）
- **markdown-it** + **markdown-it-anchor** — Markdownレンダリング
- **Highlight.js** — シンタックスハイライト（ライト/ダーク対応）

### デプロイ・インフラ
- **Cloudflare Workers** (`@opennextjs/cloudflare`。設定は `wrangler.jsonc` と `open-next.config.ts`)
- **Cloudflare R2** — 画像ホスティング（eyecatch等）
- **Workers Caching** — Worker の応答をキャッシュ。5分より古いページはそのまま返し、裏で描き直す（7日まで）
- **GitHub Actions** — CI/CD（ビルド→デプロイ→キャッシュパージ→ウォーム）
- **`dynamic = 'force-dynamic'`** — Notion から読むルートはリクエストのたびに描画する（`runtime = 'edge'` は OpenNext 非対応なので使わない）

### 画像生成
- **Gemini Nano Banana Pro** (`gemini-3-pro-image-preview`) — eyecatch自動生成
- **sharp** — PNG→WebP変換
- 生成スクリプト: `scripts/generate-eyecatch.mjs`
- **OGP 画像**（SNS で共有したときの画像。#778）— アイキャッチに記事タイトルを重ねた JPEG。画像生成 AI は使わない
  - デプロイのたびに `scripts/generate-og-images.mjs` が GitHub Actions の Chrome で描き、R2 の `images/og/` に置く。作るのは新しい記事と、タイトル（`SEO Title` を含む）かアイキャッチを変えた記事の分だけ
  - デプロイの間に公開した記事の分は、Worker の15分ごとの定期実行（`worker/ogImages.js`）が、同じ HTML を Cloudflare の Browser Run で描いて作る（#791）。一覧を R2 の `images/og/manifest.json` にも置き、Worker が実行中に読む（`src/lib/ogManifest.ts`）。画像ができた記事のページは、次の回が入れ替える。公開してから画像が替わるまで18〜33分
  - Browser Run は有料プランに月10時間まで含まれる。1枚は1秒ほど。1回5枚・1日20枚・1か月1時間を超えたら作らない（`worker/ogImages.js` の先頭）。使った時間は R2 の `kt-tech-blog-pages` の `og/usage.json` と、Workers Logs の `[og]` の行に出る
  - 使える画像の一覧は `src/generated/og-images.json` に書かれ、ビルドに入る。リポジトリには空の `{}` を置いておく（中身はコミットしない）
  - `src/lib/ogImage.ts` が一覧と今のタイトル・アイキャッチを比べ、一致したときだけ使う。一致しなければアイキャッチを使うので、Notion を直してから次のデプロイまではアイキャッチが出る
  - 見た目は `scripts/og-image-template.mjs`。変えたら `TEMPLATE_VERSION` を上げる（全記事を作り直す）
  - 検索結果用の `thumbnail`、RSS、構造化データ、記事内のリンクカードはアイキャッチのまま

### 本文の画像の大きさ（#450）
- `scripts/generate-image-sizes.mjs` がビルドの前に本文の画像を測り、`src/generated/image-sizes.json` に書く。`src/lib/imageSize.ts` が `<img>` に width と height を付け、読み込む前から場所を空ける
- リポジトリにあるのは空の `{}`（中身はコミットしない）。前回の結果は本番の `/image-sizes.json` から読み、編集された記事だけを測り直す
- 新しい記事の画像に大きさが付くのは、次のデプロイから

## 重要な制約事項

### Cloudflare Workers（OpenNext）
- **ISR (`revalidate`) と `generateStaticParams()` は使わない** — 鮮度は Workers Caching で決める
- Notion から読むルートには `export const dynamic = 'force-dynamic'` を設定すること（無いとビルド時の内容が焼き込まれる）
- `export const runtime = 'edge'` は OpenNext が対応していないので付けない
- ファイルシステムに依存する Node.js API（`fs` など）は使えない
- `@notionhq/client` はアプリでは使わない → REST API直接fetch

### Notion API
- **Database ID (REST)**: `2eca0ffb73d181ffba0aecf7cad44701`
- **Data Source ID (SDK/MCP)**: `2eca0ffb-73d1-811b-aa8e-000bb9c14a3c`
- `libs/notion.ts` で直接 `fetch()` を使用
- Worker の isolate ごとに状態が分かれるため、ランタイムでの全体のレート制限はしていない（往復は `libs/notionCache.ts` で減らす）

### 記事URL構造
- microCMS移行記事: `/blogs/{microCMS-ID}` (例: `/blogs/psl309s8itir`)
- Notion記事: `/blogs/{slug}` or `/blogs/{page-id}` (例: `/blogs/production-deploy-troubleshooting`)
- SlugはNotionのSlugプロパティで管理

### キャッシュ戦略
- Workers Caching: 5分より古いページはそのまま返し、裏で描き直す（7日まで）。期限は `worker/index.js` が `Cloudflare-CDN-Cache-Control` で付ける。`next.config.js` の `s-maxage` は「共有キャッシュに載せてよい」の印
  - `Cache-Control` の `s-maxage` のままだと stale を返さず、描画が終わるまで読者を待たせる（EXPIRED、#686）
  - `cross_version_cache` でデプロイ後もキャッシュを使い続ける。本番の見た目を確かめるときは、毎回違うクエリ（`?check=1` など）を付けると新しいビルドのページが出る（#768）
  - 見た目を作るコード（`src`・`libs`・`styles`・`interface`・`next.config.js`）が変わったデプロイのあとは、定期実行（`worker/deployed.js`）がページのキャッシュを全拠点から1回消す（#818）。R2 の全記事が新しいコードで描かれてから消すので、デプロイから5〜25分かかる。結果は Workers Logs の `[deploy]` の行。依存パッケージや `worker/` だけの変更では消さない
  - ゾーンのパージ（API・ダッシュボード）は Workers Caching に効かない
- 記事ページは、完成した HTML を R2（`kt-tech-blog-pages`）にも置く（#787、`worker/pageStore.js`）。近くの拠点のキャッシュに無いときは、描かずに R2 のページを返す
  - 1時間より古いページと、前のデプロイのページは、返したあとで描き直す。関連記事や新着の欄は、その分だけ遅れて入れ替わる
  - R2 から返したかは応答ヘッダー `X-Page-Store`（`hit` / `stale` / `miss`）で分かる。`?check=1` のような知らないクエリが付いた URL は必ず描く（ヘッダーは付かない）。読者を待たせた時間は Workers Logs の `[page-store]` の行に出る
  - 記事の head の `<meta name="kt:edited">` は、R2 のページが直す前の記事から描いたものかを見分けるための目印。消さないこと
  - バケットの中身は消してよい。次の表示で作り直される
- Notion で直した記事は、15分ごとの定期実行（Cron Trigger、`worker/refresh.js`）が描き直して R2 のページを入れ替え、キャッシュから消す。直してから新しいページが出るまで17〜32分（#777）。公開をやめた記事は R2 からも消す。結果は Workers Logs の `[refresh]` の行に出る
- ゾーンの Cache Rule（7日）は Pages 時代のもので、Worker の応答には効かない
- デプロイ時にゾーンのキャッシュ（画像など）を全パージ→全ページを一度開く（CI/CDで自動実行。新しくなるのは GitHub Actions に近い拠点だけ）
- 前のビルドの `/_next/static/` のファイルは、配信をやめてから30日はデプロイのたびに足して上げ続ける（`scripts/retain-static-assets.mjs`、一覧は本番の `/static-history.json`。#733）

## ディレクトリ構造

```
kt-tech.blog/
├── src/
│   ├── app/                    # App Router (Next.js 16)
│   │   ├── layout.tsx         # ルートレイアウト
│   │   ├── page.tsx           # ホームページ
│   │   ├── blogs/
│   │   │   ├── [blogId]/      # ブログ詳細（force-dynamic。loading.tsx は置かない #749）
│   │   │   └── page/[pageId]/ # ページネーション（force-dynamic + loading.tsx）
│   │   ├── categories/        # カテゴリ別記事（force-dynamic + loading.tsx）
│   │   ├── tags/              # タグ別記事（force-dynamic + loading.tsx）
│   │   ├── archives/          # アーカイブ（force-dynamic + loading.tsx）
│   │   ├── searches/          # 検索機能
│   │   ├── about/             # Aboutページ
│   │   └── api/
│   │       ├── notion-image/[blockId]/ # Notion画像の署名URLを取り直す
│   │       └── reactions/[slug]/       # 「参考になった」の件数（D1）
│   ├── components/            # 再利用可能コンポーネント
│   │   └── Reaction/          # 「参考になった」ボタン（Turnstile）
│   └── lib/
├── libs/
│   ├── notion.ts              # Notion REST API クライアント（直接fetch）
│   └── gtag.ts                # Google Analytics
├── migrations/
│   └── 0001_reactions.sql     # D1 のスキーマ（reactions）
├── infra/                     # Terraform（D1・Turnstile）。手順は infra/README.md
├── env.d.ts                   # CloudflareEnv（D1 バインディングなど）の型
├── wrangler.jsonc             # Worker の設定（D1 のバインディングなど）。デプロイ・preview・next dev が読む
├── open-next.config.ts        # OpenNext の設定
├── scripts/
│   ├── generate-eyecatch.mjs      # eyecatch生成（未設定のみ、WebP出力）
│   ├── generate-eyecatch-all.mjs  # eyecatch全記事生成（WebP出力）
│   ├── generate-og-images.mjs     # 記事のOGP画像を作ってR2に置く（deploy.yml が実行）
│   ├── og-image-template.mjs      # OGP画像の見た目（HTML）
│   ├── og-image-card.mjs          # OGP画像に載せるものとファイル名の決め方。上のスクリプトと worker/ogImages.js が使う
│   └── auto-link.test.mjs         # Notion の誤った自動リンクの判定（src/lib/autoLink.ts）のテスト。pr-check.yml が実行
├── styles/
│   ├── markdown.css           # 記事本文のスタイル（callout UI含む）
│   └── hljs-theme.css         # シンタックスハイライト（ライト/ダーク対応）
├── .github/workflows/
│   ├── deploy.yml             # デプロイ + キャッシュパージ + ウォーム
│   ├── pr-check.yml           # PR チェック（ビルド + Lighthouse）
│   └── measure.yml            # 週1の本番計測（Lighthouse 中央値 → Issue #621 にコメント）
└── public/
    └── images/
```

## 環境変数

ローカルの秘密情報は **1Password**（保管庫 `Private` / アイテム `[Private] kt-tech.blog 認証情報`（ID `a2lul7aruumpg63hnrzzrkqlhi`。参照は名前の変更に強いよう ID で書く））に置き、
`op run` で実行時にだけプロセスへ渡す。参照の一覧はリポジトリ直下の `.env.op`
（`KEY=op://Private/a2lul7aruumpg63hnrzzrkqlhi/KEY`、値は入っていないのでコミット済み）。
Terraform 用は `infra/.env.op` に分けてある（`infra/tf.sh` が自分で `op run` する）。

| 用途 | コマンド |
|---|---|
| 開発サーバー | `npm run dev:op` |
| 本番相当の確認 | `npm run preview:op`（`.dev.vars` を生成する。平文なので使い終わったら消してよい） |
| スクリプト | `op run --env-file=.env.op -- node scripts/xxx.mjs` |
| Terraform | `cd infra && ./tf.sh plan` |

- `.env.local` も引き続き使える（互換）。`npm run dev` / `npm run preview` / `node scripts/...` は
  `.env.local` を読む。両方ある場合は `op run` で渡した値が優先される
- **値を画面やログに出さないこと。** 確認するときはキー名だけを出す
- GitHub Actions は GitHub Secrets のまま（1Password は使っていない）
- Notion のトークンは2つ。`NOTION_API_KEY` は読み取り専用（本番・ビルド・ウォーム・ローカル）、
  `NOTION_SYNC_API_KEY` は書き込みもできる別インテグレーションで、deploy.yml の
  「Sync article metadata to Notion」ステップにだけ渡す（GitHub Secrets のみ。#572）
- 1Password の `CLOUDFLARE_API_TOKEN` は Terraform 用のトークンで、GitHub Secrets の同名の値とは別物

### ビルド時 + ランタイム（GitHub Secrets に設定。deploy.yml が Worker の Secret にも入れる）
```env
NOTION_API_KEY=ntn_xxx           # Notion APIトークン（Secret）
NOTION_DATABASE_ID=xxx           # Notion Database ID (REST API用)
NEXT_PUBLIC_GA_ID=G-xxx          # Google Analytics
SITE_URL=https://kt-tech.blog   # サイトURL
```

### 「参考になった」（Issue #455）
```env
NEXT_PUBLIC_TURNSTILE_SITE_KEY=xxx  # Turnstile のサイトキー。ビルド時に埋まるので GitHub Secrets に。未設定ならボタンを出さない
TURNSTILE_SECRET_KEY=xxx            # Turnstile のシークレット。ランタイムで使う。GitHub Secrets に置けばデプロイで Worker の Secret に入る
```

D1 はバインディングで渡す（環境変数ではない）。`wrangler.jsonc` の `d1_databases` に
D1 データベース `kt-tech-blog-reactions` を変数名 `DB` で書いてある。
バインディングが無い環境では `/api/reactions/*` が 503 を返し、ボタンは出ない。

### CI/CD用（GitHub Secretsのみ）
```env
CLOUDFLARE_API_TOKEN=xxx         # Cloudflare API
CLOUDFLARE_ACCOUNT_ID=xxx        # Cloudflare アカウントID
CLOUDFLARE_ZONE_ID=xxx           # キャッシュパージ用
```

### eyecatch生成スクリプト用（ローカルのみ。1Password の `.env.op` 経由）
```env
GEMINI_API_KEY=xxx               # Gemini API
R2_ENDPOINT=xxx                  # Cloudflare R2
R2_ACCESS_KEY=xxx                # R2アクセスキー
R2_SECRET_KEY=xxx                # R2シークレットキー
NEXT_PUBLIC_BUCKET_NAME=xxx      # R2バケット名
NEXT_PUBLIC_R2_BUCKET_URL=xxx    # R2パブリックURL
```

## Notion のデータベースプロパティ

必須のもの以外は、埋めなくても記事は問題なく表示される（プロパティ自体が
未作成のデータベースでも落ちない）。

| プロパティ | 型 | 必須 | 用途 |
|---|---|---|---|
| `Title` | Title | ○ | 記事タイトル |
| `Slug` | Text | | URL。未設定ならページIDを使う |
| `Status` | Select | ○ | `Published` のものだけ公開される |
| `Created` | Date | | 公開日。未設定なら Notion の作成日時 |
| `Category` | Select | | カテゴリ。`PF` は一覧・検索・関連記事から除外される |
| `Tags` | Multi-select | | タグ |
| `Eyecatch` | URL | | アイキャッチ。未設定ならページのカバー画像 |
| `OGP Description` | Text | | 検索結果・OGPの説明文 |
| `SEO Title` | Text | | 検索結果・OGP用のタイトル。未設定なら `Title`（先頭のカテゴリ名【】は外す）。H1・一覧の表示は `Title` のまま |
| `Summary` | Text（複数行） | | 「この記事でわかること」。改行で1項目 |
| `Prerequisites` | Text | | 対象読者・動作環境。要約の下に出る |
| `Changelog` | Text（複数行） | | 更新履歴。`YYYY-MM-DD 内容` を1行1件。日付で始まらない行は無視される |
| `Series` | Select | | 連載名 |
| `SeriesOrder` | Number | | 連載内の順序。未設定なら公開日順にフォールバック |

## 本文の書き方（Notion ブロックの扱い）

| Notion での書き方 | 出力 |
|---|---|
| Heading 1 / 2 / 3 | `h2` / `h3` / `h4`（`h1` は記事タイトルなので1段下げる） |
| コードブロックのキャプション | ファイル名として表示。`言語:ファイル名` 形式（Zenn 記法） |
| 同キャプションに `{1,3-5}` | その行をハイライト |
| コードブロックの言語 `diff ts` | 差分表示。行頭の `+` / `-` を色分けする |
| コードブロックの言語 `mermaid` | 図として描画（クライアント側） |
| Equation（ブロック/インライン） | KaTeX で数式に |
| Embed / Video（YouTube・CodeSandbox 等） | 埋め込み。判別できないURLはリンクカード |
| Quote の最終行 `— 出典` | `<cite>` として切り出す |
| Callout の色 | 種別に対応（gray/brown→メモ、green→Tips、blue/purple→ポイント、yellow/orange→注意、red/pink→重要） |
| 本文に `[^1]` と `[^1]: 説明` | 脚注 |
| `[toc]` だけの段落 | 目次の目印として除去される（コードブロック内の `[toc]` は残る） |

## 開発時の注意点

1. **force-dynamic**: Notion から読むルートには `export const dynamic = 'force-dynamic'` を設定（`runtime = 'edge'` は使わない）
2. **ISR/SSG不可**: `revalidate` も `generateStaticParams` も使えない
3. **Notion API**: REST API直接fetch（SDKはcrypto依存で使えない）
4. **画像ドメイン**: `next.config.js` の `remotePatterns` に追加が必要
5. **callout UI**: Notionのcalloutブロックは `:::callout` マーカー → プレースホルダー → HTML変換の3段階処理
6. **見出し**: 絵文字は本文にそのまま残す。目次とアンカーIDを作るときだけ `stripEmoji()`（`src/lib/emoji.ts`）で落とす
7. **ビルド**: `npx opennextjs-cloudflare build` で一括ビルド（`.open-next/worker.js` に出る）。
   wrangler の入口は `.open-next/worker.js` を包んだ `worker/index.js`。「見つかりません」のページ（`not-found.tsx` の `<meta name="kt:status" content="404">` が目印）を
   ステータス 404・`s-maxage=60` にして返す（#730）。ストリーム中の `notFound()` はステータスが 200 のままになるため
8. **`.npmrc`**: `legacy-peer-deps=true` が必要（vercel build互換）
9. **コミットメッセージ**: wrangler deployで日本語が拒否されるためCI/CDではASCII指定
10. **Workerバンドルサイズ**: 圧縮後の上限は Free プラン 3 MiB、Paid プラン 10 MiB（PR Check の Worker size に出る）。
    クライアント専用の重いライブラリ（mermaid など）は `next/dynamic` の `ssr: false` で
    隔離しないと Worker のバンドルに載る（`src/components/Mermaid/MermaidLoader.tsx` 参照）
11. **Notion画像の署名切れ**: アップロード画像のURLは1時間で失効するため、本文には
    `/api/notion-image/[blockId]?s=署名` を埋めてリクエスト時に取り直す。署名
    （`libs/imageSignature.ts`、NOTION_API_KEY から導出した HMAC）が合わない ID は
    Notion に問い合わせずに 404 にする（#570）
14. **存在しない記事**: `getDetail` は一覧（キャッシュ済み）に無い slug を Notion に問い合わせずに
    「無い」とする。Notion のエラーは notFound にせず error.tsx に回す（#570）
12. **色**: `--foreground` / `--background`（shadcn のトークン、値は slate）に一本化。
    `--foreground-rgb` 系は廃止済み
13. **CSP**: `next.config.js` で強制している（#573）。外部のスクリプト・通信先・埋め込み先を足すときは、
    CSP の許可も足す。止まったものは Workers Logs の `[csp-report]` で見られる

## 「参考になった」（D1）の運用

- 件数は D1 `kt-tech-blog-reactions` の `reactions` テーブルに1記事1行（キーは `Blog.id`）
- バインディングは `wrangler.jsonc` で管理する。ダッシュボードで足しても次のデプロイで消える
- 本番へのスキーマ適用（初回・変更時。ファイル名で DB を引くので ID は書かなくてよい）:
  `npx wrangler d1 execute kt-tech-blog-reactions --remote --file=migrations/0001_reactions.sql`
- ローカルで試す: `npm run db:migrate:local` → `.env.local` に Turnstile のテスト用キー
  （サイトキー `1x00000000000000000000AA` / シークレット `1x0000000000000000000000000000000AA`、
  必ず通る公開のダミー）を入れて `npm run dev`。データは `.wrangler/` に残る
- `npm run preview`（opennextjs-cloudflare preview）は wrangler.jsonc のローカル D1 を使う。先に `npm run db:migrate:local` を流す
- 本番の件数を見る: `cd infra && op run --env-file=.env.op -- npx wrangler d1 execute kt-tech-blog-reactions --remote --command "SELECT * FROM reactions ORDER BY count DESC"`
  （Terraform 用トークンで読める。Analytics の読み取り権限は無いので Turnstile の統計は見られない）

### 計測（GA4。#581）

件数だけでは「ボタンまで来ていない／来たが押さない／押したが失敗」が区別できないので、
`ReactionButton` から GA4 にイベントを送っている。記事ごとの比較は GA が自動で付ける `page_path` で行う。

| イベント | タイミング | パラメータ |
|---|---|---|
| `reaction_view` | ボタンが半分以上画面に入った（1回だけ） | `already_reacted` |
| `reaction_click` | 押した | `retry`（失敗後の再試行なら 1） |
| `reaction_success` | 加算まで成功 | なし |
| `reaction_error` | 失敗 | `reason`（`turnstile_load` / `turnstile_error` / `turnstile_timeout` / `turnstile_expired` / `turnstile_missing` / `http_NNN` / `unknown`） |

- `reason` は GA のカスタムディメンション `reaction_error_reason`（イベントスコープ）として登録済み。
  GA の表示名は英数字とアンダースコアしか使えない
- 見る比率: 到達率 `reaction_view / page_view`、押下率 `reaction_click / reaction_view`、成功率 `reaction_success / reaction_click`
- GA4 はアカウント `290079194` / プロパティ `412429977`（測定 ID `G-DSCWD1G3BR`）。管理者は本人の個人アカウントのみ
- 自分の閲覧も数えられる（内部トラフィックの除外は未設定）。少ない件数のうちは自分の分に注意

## 改善効果の計測（#621）

改善の前後比較は Issue #621 にまとめる（改善と反映日時の一覧・改善ごとの指標・計測コメント）。

- `measure.yml` が毎週月曜 9:00 JST に本番を Lighthouse で測り、#621 に表をコメントする。
  トップと記事3本 × モバイル・PC、各3回の中央値と前回比。手動実行は Actions → Measure → Run workflow
- 測るページは `scripts/measure-lighthouse.mjs` の `PAGES`。変えると前回比が出ない行ができるので、理由を書いて足す
- PR Check の Lighthouse は1回計測でぶれが大きい（トップの LCP が同じ週に 6.2〜8.6 秒）ので比較には使わない
- Search Console・GA4 は Actions から読んでいない。比較の時期に画面で読み、数字を #621 にコメントする

## 重要なコマンド

| コマンド | 説明 |
|---------|------|
| `npm run dev` | 開発サーバー起動 |
| `npm run dev:op` | 開発サーバー起動（1Password から環境変数を渡す） |
| `npm run build` | プロダクションビルド |
| `npm run lint` | ESLint実行 |
| `npm run db:migrate:local` | ローカルの D1 に migrations/ を適用 |
| `npm run cf:build` | Cloudflare Workers 用ビルド（OpenNext） |
| `op run --env-file=.env.op -- node scripts/generate-eyecatch.mjs` | eyecatch未設定記事に画像生成（WebP） |
| `op run --env-file=.env.op -- node scripts/generate-eyecatch.mjs --dry-run` | 対象記事の確認のみ |
