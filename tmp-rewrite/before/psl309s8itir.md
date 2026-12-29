# 【React × Github Pages】簡単に自己紹介サイト作ってみた。

- URL: https://kt-tech.blog/blogs/psl309s8itir
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-09-26
- 最終更新: 2026-12-06
- カテゴリ: 勉強会
- タグ: React

## この記事でわかること

- Vite + React + TypeScript でプロジェクトを立ち上げ、TailwindCSS と shadcn/ui を入れるまでの手順
- gh-pages を使って GitHub Pages に無料でデプロイする方法
- react-router を使ったときにデプロイ先で画面が真っ白になる原因

## 前提

TypeScript / React / Git / GitHub の基礎知識、Node.js 実行環境、IDE（VSCode 等）。記事の手順は Tailwind CSS v3 時点のものです（v4 の手順は本文の注記を参照）

## 概要

この記事ではReactとGithubPagesを使って簡単に自己紹介サイトをデプロイしようと思います。

ハンズオン形式で進めていきますが、詳細な説明はしないので詳しく知りたい方は各単語を検索してみていただけると幸いです。

他にもなるべくレイアウトを一から実装するのは割と面倒なのでchatGPTやGithub Copilotを使って最低限の実装をしてもらっています。

## 使用するツール

使用したツールや技術などをまとめておきます。

- 言語: TypeScript
- ビルド: Vite
- CSS : TailwindCSS
- UI: shadcn/ui
- デプロイ先: Github Pages
- AIツール: chatGPT(o1 preview),Github Copilot

## 手順

### プロジェクトの作成

まずはプロジェクトを作成しようと思います。

下記のコマンドをターミナルで打ち込んでください。

```bash
npm create vite@latest
```

こんな感じで順番に選択していきました。

project名は自由に決めましょう。

型安全でやりたいのでTypeScriptを選択しましたが、SWCを使うかどうかは正直このプロジェクトではどっちでもいいかなという感じです。

```text
create-vite@5.5.2
Ok to proceed? (y) y
✔ Project name: … kt-profile-site
✔ Select a framework: › React
✔ Select a variant: › TypeScript + SWC
```

無事に終わったら下記のように表示されると思います

```text
Scaffolding project in /Users/koki-takahashi/Desktop/Private/kt-profile-site...

Done. Now run:

  cd kt-profile-site
  npm install
  npm run dev
```

上記のコマンド通りに実行し起動後、 `localhost:5173` にて下記のように表示されていれば問題ありません。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm1isnznp00003b6uzvhr2xim.png)

### 必要なパッケージ

今回使おうと思ってるパッケージは下記の通りです。

- tailwindcss
- shadcn/ui
- react-router

### TailwindCSSのセットアップ

> **注意**
>
> <strong>この節は Tailwind CSS v3 時点の手順です。</strong> v4（2025年1月リリース）でセットアップが結構大きく変わって、<strong>`tailwind.config.js`</strong><strong> も </strong><strong>`postcss`</strong><strong> / </strong><strong>`autoprefixer`</strong><strong> も不要</strong>になりました。v4 では下記の3つだけでOKです。
>
> 1. `npm install tailwindcss @tailwindcss/vite`
> 1. `vite.config.ts` の plugins に `tailwindcss()` を追加
> 1. CSS に `@import "tailwindcss";` の1行を書く（`@tailwind base` 等は不要）
>
> テーマの拡張は CSS の `@theme` ブロックでやります。下の手順は v3 を使う場合のものとして読んでもらえればと思います。

まずは下記のコマンドの通り実行しましょう。

```bash
npm install -D tailwindcss postcss autoprefixer

npx tailwindcss init -p
```

次に生成された `tsconfig.json` を編集します。

`compilerOptions` の部分を追加する感じです。

```json
{
  "files": [],
  "references": [
    {
      "path": "./tsconfig.app.json"
    },
    {
      "path": "./tsconfig.node.json"
    }
  ],
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

さらに `tsconfig.app.json` も編集します。

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": [
        "./src/*"
      ]
    }
  }
}
```

そして `tailwind.config.js` も修正します。

```javascript
export default {
  content: [
    './src/**/*.{js,jsx,ts,tsx}', 
    './public/index.html',
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
```

さらに `index.css` にも記述を追加します。

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

最後に `vite.config.ts` でエラーが出ないように下記のコマンドとファイルの編集を行います。

```bash
npm i -D @types/node
```

```typescript
import path from "path"
import react from "@vitejs/plugin-react-swc"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  base: "./",
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
})
```

セットアップが終わったら試しにTailWindCSSが反映されているかみてみましょう。

下記のように表示されていたら問題ありません。色や、幅、文字の大きさなど色々と設定ができているはずです。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm1iso6nd00013b6uw2lmw81f.png)

### shadcn/uiのセットアップ

下記のコマンドを打ちましょう

```bash
npx shadcn@latest init
```

例えばで、アコーディオンとかを入れて表示してみました。導入の方法は簡単で、shadcn/uiの公式ページで使いたいコンポーネントを探してinstallするだけで使えます。

割とリッチなUIが簡単に実装できました。

背景色が悪いですが、こんな感じになりました。しっかり色を決めて分ければ綺麗なページになると思います。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm1isprn600043b6uq5ucliu7.png)

### react-routerの導入

ページごとにコンポーネントを分けて管理したいと思うので、`react-router`を導入します。

> **ポイント**
>
> <strong>v7 以降は </strong><strong>`react-router-dom`</strong><strong> が </strong><strong>`react-router`</strong><strong> に統合されました。</strong> v7 では互換のため `react-router-dom` も残っていますが、新規なら `npm install react-router` で、import 先も `react-router` にしておくのが無難かなと思います（`RouterProvider` だけは `react-router/dom` から）。v8 では移行が必須になるみたいです。

```bash
npm install react-router-dom
```

### ページの作成

ここはそれぞれ自由にやっていただけたらという感じです。

自分はreact-routerの導入まで済んだので必要なページを用意して編集しました。個人的にはportfolioサイトには、自己紹介、スキル、ポートフォリオ、連絡先などが別ページで用意されていることが多いと思うので4つのページを作るとします。

ここのレイアウト作成にchatGPT(o1 mini)を使いました。すごく簡単にできるのでおすすめです。tailwindcss,shadcn/uiを使っているのでv0なんかを使うのが一番おすすめです。

react-routerの記述を参考にしていただければと思うので、それだけ貼っておきます。

```typescript
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Contact,Skill,Top,Portfolio } from './pages';
import {
  createBrowserRouter,
  RouterProvider,
} from "react-router-dom";
import { Layout } from './components/layouts/Layout/Layout';

const router = createBrowserRouter([
  { path: "/", element: <Layout><Top /></Layout> },
  { path: "/skill", element: <Layout><Skill /></Layout> },
  { path: "/contact", element: <Layout><Contact /></Layout> },
  { path: "/portfolio", element: <Layout><Portfolio /></Layout> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
```

## デプロイ

それではある程度ページを作り終えたところでgithub pagesにデプロイしてみましょう。

### package.jsonの修正

デプロイ前準備としてpackage.jsonに追加の記述をします。

```json
"predeploy": "npm run build",
"deploy": "gh-pages -d dist"
```

### リポジトリの作成と紐付け

まずはgithubでリポジトリを作成して紐付けをします。こんな感じで作成しました。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm1isow5a00023b6u7urlucde.png)

### Github Pagesへのデプロイ

`npm run deploy`を実行します。

その後、settingsで下記のように変更をしてsaveします。URLが発行されたらそれをみて問題なく表示されていたらOKです。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm1isp3rj00033b6ui2c922wp.png)

### デプロイ後に画面が真っ白になるとき

react-router を使っていると、デプロイ後に画面が真っ白になったり、`/skill` みたいな下層ページを直接開くと 404 になったりします。

原因は2つあるみたいです。

> **ポイント**
>
> <strong>1. GitHub Pages は静的ファイルを返すだけ</strong>
>
> SPA はすべての URL を `index.html` で受けて JS 側で振り分けるんですが、GitHub Pages は `/skill` という URL に対して `skill` というファイルを探しに行って、見つからないので 404 を返しちゃいます。
>
> <strong>2. パスの起点がずれている</strong>
>
> プロジェクトページの URL は `https://<user>.github.io/<repo>/` なのに、`createBrowserRouter` は `/` を起点だと思ってるんですよね。

一番手っ取り早いのは <strong>`HashRouter`</strong><strong> に変える</strong>方法です。URL に `#` が入っちゃいます（`/#/skill`）が、`#` 以降はサーバーに送られないので 404 になりません。設定も要らないので楽です。

```typescript
import { createHashRouter, RouterProvider } from "react-router-dom";

const router = createHashRouter([
  { path: "/", element: <Layout><Top /></Layout> },
  { path: "/skill", element: <Layout><Skill /></Layout> },
]);
```

URL をきれいにしておきたい場合は、`createBrowserRouter` のまま <strong>`basename`</strong><strong> を渡し、</strong><strong>`404.html`</strong><strong> を置いて </strong><strong>`index.html`</strong><strong> に戻す</strong>方法になります。

```typescript
const router = createBrowserRouter(routes, {
  basename: "/kt-profile-site",  // リポジトリ名
});
```

あと、`vite.config.ts` の `base` もリポジトリ名に合わせておきます。

```typescript
export default defineConfig({
  base: "/kt-profile-site/",  // 上の base: "./" から変更
  // ...
});
```

> **Tips**
>
> <strong>迷ったら </strong><strong>`HashRouter`</strong><strong> でいいと思います。</strong>自己紹介サイトなら URL の見た目はそこまで気にならないですし、設定を増やさない分だけ壊れにくいです。ちなみに独自ドメインを当てる予定があるなら、その時点で `basename` は要らなくなります。

## まとめ

ページは問題なく確認できましたでしょうか？

Vite + React + TypeScript なら、プロジェクト作成から公開まで 1 日あれば終わると思います。静的なページで無料で公開するならgithub pagesとてもいいなと思いました。これからも使っていこうと思います。

ちなみに<strong>つまずくのはほぼ </strong><strong>`react-router`</strong><strong> との組み合わせ</strong>です。SPA を静的ホスティングに置くときの定番みたいなので、先に知っておくと楽だと思います。

## 参考リンク

- [Vite 公式ドキュメント](<https://vite.dev/>)
- [React Router 公式ドキュメント](<https://reactrouter.com/>)
- [shadcn/ui](<https://ui.shadcn.com/>)
- [GitHub Pages で React Router を使った SPA サイトを動かす方法](<https://maku.blog/p/9u8it5f/>)
