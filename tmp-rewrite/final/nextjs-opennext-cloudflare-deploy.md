# 【設定・環境構築】Next.js アプリを OpenNext で Cloudflare Workers にデプロイする

- URL: https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-26
- 最終更新: 2026-12-25
- カテゴリ: 設定・環境構築
- タグ: Next.js, Cloudflare, TypeScript

## この記事でわかること

- OpenNext（@opennextjs/cloudflare）で Next.js を Workers 向けにビルドする手順
- wrangler.jsonc の書き方と nodejs_compat_v2 で何が使えて何が使えないか
- fs がない環境でファイルを読んでいた箇所の逃げ方
- Pages と Workers をどちらにするかの判断基準（別記事との関係）

## 前提

Next.js 15 以上（App Router）、Cloudflare アカウントと Workers の有効化、wrangler CLI が入っていること。

> **メモ**
>
> Next.js 16 (App Router) のアプリを、OpenNext (@opennextjs/cloudflare) で Cloudflare Workers にデプロイしたときの手順です。fs モジュール問題、Suspense 境界、wrangler の設定あたりのポイントをまとめました。

## はじめに

Next.js は Vercel 向けに作られているので、Cloudflare Workers でそのまま動かすことはできません。ただ、OpenNext というブリッジ的なライブラリを使うと、Next.js のビルド出力を Workers で動く形に変換してくれます。

この記事では、anoni アプリ（Next.js 16 / App Router）を Cloudflare Workers に移したときの手順と、ハマったところを書いていきます。

> **ポイント**
>
> <strong>別記事との関係について</strong>: 別記事の [Cloudflare Workers→Pages出戻り記](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>) では、このブログ自体を Workers から Pages に戻した話を書いています。矛盾しているように見えるんですが、載せているものが違います。あっちは「ほぼ静的なコンテンツサイト」なので、CDN から直で返すほうが速かったです。こっちは「Node.js API やセッションを使うアプリ」なので、Workers が向いています。
>
> なお 2026 年時点では Cloudflare Pages がメンテナンスモードに入り、`@cloudflare/next-on-pages` も非推奨になりました。これから新規で選ぶなら、本記事の Workers + OpenNext が公式の推奨経路です。
>
> <strong>追記（2026年12月）</strong>: このブログも、12月3日に Workers（OpenNext）へ移しました。理由は「[一度やめた Cloudflare Workers に、もう一度ブログを移した](<https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again>)」に書いています。

---

## 1. OpenNext の導入

OpenNext（`@opennextjs/cloudflare`）と wrangler を入れます。

```bash
bun add @opennextjs/cloudflare wrangler
```

設定ファイルを作ります。

```typescript
// open-next.config.ts
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
export default defineCloudflareConfig({});
```

## 2. wrangler.jsonc の設定

```json
{
  "name": "anoni-dev",
  "main": ".open-next/worker.js",
  "compatibility_date": "2025-02-26",
  "compatibility_flags": ["nodejs_compat_v2"],
  "assets": {
    "directory": ".open-next/assets",
    "binding": "ASSETS"
  }
}
```

> **Tips**
>
> `nodejs_compat_v2` フラグを付けると、Workers 上で一部の Node.js API がポリフィルされます。ただし、上の `compatibility_date`（2025-02-26）だと <strong>fs は使えません</strong>。`nodejs_compat` と 2025-09-01 以降の日付にすると `fs` も使えますが、見えるのは `/tmp` や `/bundle` などの仮想ファイルシステムで、`/tmp` に書いたファイルはリクエストが終わると残りません。`net` は外向きの TCP 接続なら使えます（`net.Server` は不可）。`child_process` は動きません。

## 3. fs モジュール問題の解決

キャラクタープロンプト（`.md` ファイル）を `fs.readFileSync` で読んでいたところが、エラーで落ちました。なので、中身を TypeScript の定数ファイルに変換して埋め込む形にしました。

```typescript
const PROMPTS: Record<string, string> = {
  "char-a.md": `ここにプロンプト内容...`,
  "char-b.md": `ここにプロンプト内容...`,
};

export function getPrompt(fileName: string): string {
  const content = PROMPTS[fileName];
  if (!content) throw new Error(`Prompt not found: ${fileName}`);
  return content;
}
```

> **Tips**
>
> `.md` → `.ts` の変換はパッと見だと「なんで？」ってなるので、PR には「この設定の Workers では fs が使えない」という背景を書いておきましょう。中身が大きいなら、ビルド時に生成するとか、R2 とかに置いて fetch するやり方もあります。

## 4. Suspense 境界の追加

`useSearchParams()` を使うコンポーネントには Suspense 境界が必須です。ちなみにこれは Next.js 15 以降の仕様で、Workers 以外でも同じです（無いとビルドが止まります）。

```typescript
import { Suspense } from "react";

export default function ChatPage() {
  return (
    <>
      <Suspense>
        <WelcomeToast />
      </Suspense>
      <ChatPageContainer />
    </>
  );
}
```

## 5. ビルドとデプロイ

```bash
# Workers 向けビルド
npx opennextjs-cloudflare build

# デプロイ
npx wrangler deploy
```

## Tips

> **メモ**
>
> OpenNext はまだ活発に開発されています。Next.js のバージョンを上げたときに互換性の問題が出るかもなので、OpenNext のリリースノートもちょくちょく見ておくといいと思います。

> **メモ**
>
> 環境変数は `wrangler secret put` コマンドか、Cloudflare ダッシュボードの Workers の設定から足せます。

## まとめ

anoni の場合は、`fs` で読んでいたファイルを TS の定数にして、`useSearchParams()` を使うコンポーネントを Suspense で囲むのが主な修正でした。あとは OpenNext でビルドすれば、Next.js App Router のアプリを Workers にデプロイできます。
