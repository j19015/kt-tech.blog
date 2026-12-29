# 【設定・環境構築】OpenNext でNext.js SSGサイトをCloudflare Workersにデプロイする完全ガイド

- URL: https://kt-tech.blog/blogs/opennext-nextjs-ssg-cloudflare-workers
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-25
- カテゴリ: 設定・環境構築
- タグ: Next.js, Cloudflare

## この記事でわかること

- OpenNext を使って Next.js を Workers で動かすセットアップ一式
- generateStaticParams で SSG するときにビルドがレート制限に当たらないようにする工夫
- Workers 無料プランの CPU 10ms では動かないことと、有料プランで何が変わるか
- そして、この構成をこの後 Pages に戻した理由

## 前提

Next.js（App Router）のプロジェクトと Cloudflare アカウント。Workers 有料プラン（月 5 ドル）が実質必須です。

> <strong>概要</strong>: @opennextjs/cloudflareを使って、Next.jsのSSGサイトをCloudflare Workersにデプロイする方法をまとめました。セットアップからSSG対応、CI/CDまで、本番で動かすのに必要だった設定はひと通り載せています。

## はじめに

Cloudflare Pages で Next.js のサイトを運用していたんですが、microCMS から Notion API に移したタイミングで Node.js ランタイムが必要になって、Edge Runtime の制約がかなりキツくなってきました。OpenNext（`@opennextjs/cloudflare`）を使うと、Cloudflare Workers の上で Next.js が Node.js 互換のまま動きます。

> **メモ**
>
> <strong>先に結論を書いておくと、このブログはこの後、一度 Pages に戻しています...笑</strong>手順自体はちゃんと動くんですが、SSG で生成した HTML も Worker 経由で返るので TTFB が伸びてしまいました。その実測と判断は [Cloudflare Workers→Pages出戻り記](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>) に書いています。アプリケーションを載せるなら Workers の方が向いていると思います。
>
> その後、2026年12月3日にもう一度 Workers に移しました。今は、この記事の SSG の構成ではなく、リクエストのたびに描画して Workers Caching でキャッシュする形で動かしています。前回と変えたところは「[一度やめた Cloudflare Workers に、もう一度ブログを移した](<https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again>)」に書いています。

---

## 1. OpenNextを選んだ理由

### @cloudflare/next-on-pages の制約

`@cloudflare/next-on-pages`はCloudflare Pages向けのアダプターなんですが、下記の制約があります。

- すべてのルートに`export const runtime = 'edge'`を書かないといけない（Edge Runtime必須）
- `crypto`, `fs`, `path`等のNode.jsモジュールが使えない
- Node.js APIに依存するnpmパッケージ（@notionhq/client, cheerio等）が動かない

### OpenNextのアプローチ

`@opennextjs/cloudflare`はCloudflare WorkersのNode.js互換モードを使って、Next.jsをほぼそのまま動かしてくれます。

- Node.js APIが使える（crypto, Buffer等）
- npm パッケージの互換性が高い
- ISR / SSG / SSR すべてサポート

## 2. セットアップ

### インストール

```bash
npm install @opennextjs/cloudflare
npm install -D wrangler
# esbuildの明示的インストールが必要
npm install -D esbuild
```

### open-next.config.ts

```typescript
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import kvIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache';

export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
});
```

### wrangler.toml

```toml
#:schema node_modules/wrangler/config-schema.json
name = "kt-tech-blog"
main = ".open-next/worker.js"
compatibility_date = "2025-03-14"
compatibility_flags = ["nodejs_compat"]

[assets]
directory = ".open-next/assets"
binding = "ASSETS"

# KVはISRキャッシュに使用
[[kv_namespaces]]
binding = "NEXT_INC_CACHE_KV"
id = "your-kv-namespace-id"
```

なお 2026年12月時点の公式ドキュメントは、KV は反映に遅れが出る（結果整合）ので、キャッシュの置き場所としてはすすめていません。静的なページだけなら Workers の静的アセット、ISR も使うなら R2 を使う設定が [Caching のページ](<https://opennext.js.org/cloudflare/caching>) に載っています。

### package.json のスクリプト更新

```json
{
  "scripts": {
    "build": "next build",
    "dev": "next dev",
    "deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy",
    "preview": "opennextjs-cloudflare build && opennextjs-cloudflare preview"
  }
}
```

## 3. SSG対応

### generateStaticParamsで全ページパスを生成

SSGでは、ビルド時に全ページのパスを静的に生成しておく必要があります。

```typescript
// src/app/blogs/[blogId]/page.tsx
export async function generateStaticParams() {
  const allBlogs = await getAllBlogs(); // Notion APIから全記事取得
  return allBlogs.map((blog) => ({
    blogId: blog.id,
  }));
}
```

### ビルドワーカー数を1に制限

Notion APIにはレート制限（3リクエスト/秒）があるので、ビルド時の並列度を絞っておきます。

```javascript
// next.config.js
module.exports = {
  experimental: {
    workerThreads: false,
    cpus: 1, // ビルドワーカー数を1に制限
  },
};
```

### API呼び出し間隔の制御

```typescript
// libs/notion.ts
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function getAllBlogs(): Promise<Blog[]> {
  const pages = [];
  let cursor: string | undefined;
  
  do {
    const response = await notion.dataSources.query({
      data_source_id: DATABASE_ID,
      start_cursor: cursor,
    });
    pages.push(...response.results);
    cursor = response.next_cursor ?? undefined;
    await delay(350); // 350ms間隔でAPI呼び出し
  } while (cursor);
  
  return pages.map(pageToBlog);
}
```

## 4. CI/CD — GitHub Actions

### ワークフロー定義

```yaml
# .github/workflows/deploy.yml
name: Deploy to Cloudflare Workers

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - run: npm ci
      
      - name: Build with OpenNext
        run: npx opennextjs-cloudflare build
        env:
          NOTION_TOKEN: ${{ secrets.NOTION_TOKEN }}
          NOTION_DATABASE_ID: ${{ secrets.NOTION_DATABASE_ID }}
      
      - name: Deploy to Cloudflare Workers
        run: npx opennextjs-cloudflare deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

### Worker Secretsの同期

ランタイムで使う環境変数は、Worker Secretsにも設定しておく必要があります。

```bash
# Worker Secrets に環境変数を設定
# 引数なしで実行し、プロンプトに値を貼る（履歴に残さない）
npx wrangler secret put NOTION_TOKEN
npx wrangler secret put NOTION_DATABASE_ID
```

## 5. Workers有料プランが必要

### 無料プランの制約

Cloudflare Workersの無料プランには、CPU時間10msの制限があります。Next.jsのSSRはこれを余裕で超えるので、無料プランだと動きません。

### エラー例

```text
Error 1102: Worker exceeded CPU time limit
```

### 有料プラン（&#36;5/月）

Workers Paid プラン（&#36;5/月）にアップグレードすると、下記のように変わります。

- CPU時間: 10ms → 30秒
- リクエスト数: 10万/日 → 1000万/月
- Workers KV: 読み取り10万/日 → 1000万/月

個人ブログくらいの規模なら、&#36;5/月で十分回せると思います。

---

## Tips

> **Tips**
>
> `esbuild` は明示的にインストールしておきましょう。OpenNext のビルドで使われるんですが、peer dependency として自動で入らないことがあるみたいです

> **Tips**
>
> Notion API の呼び出しに入れた 350ms の delay は、ビルド時に全記事を連続で取る場面だけで使います。リクエストごとに 1、2 回叩くだけのランタイムでは要らなくて、入れるとその分 TTFB が伸びます。

> **Tips**
>
> `wrangler dev` でローカルプレビューするときは、`.dev.vars` ファイルに環境変数を書きます（`.gitignore` への追加は忘れずに）

> **Tips**
>
> Workers KV の namespace ID は `wrangler.toml` に書いて大丈夫ですが、<strong>API トークンとかの secret は絶対に書かないでください</strong>（リポジトリに入っちゃいます）

## 参考リンク

- [OpenNext Cloudflare](<https://opennext.js.org/cloudflare>)
- [Cloudflare Workers: 制限](<https://developers.cloudflare.com/workers/platform/limits/>)
- [Cloudflare Workers→Pages出戻り記（別記事）](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>)
- [GitHub Actions で Cloudflare Workers への CI/CD パイプラインを構築する（別記事）](<https://kt-tech.blog/blogs/github-actions-cloudflare-cicd>)

## まとめ

SSGは、generateStaticParamsで全パスを生成してビルドワーカー数を絞ればOKです。CI/CDもGitHub Actions + opennextjs-cloudflare deployで割と簡単に組めます。

ただ、無料プランのCPU 10ms制限だと動かないので、Workers有料プラン（&#36;5/月）は必須です。あと、Worker Secretsの設定を忘れると503エラーが大量に出るので気をつけてください。
