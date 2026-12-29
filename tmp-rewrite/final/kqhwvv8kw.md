# 【Next.js×microCMS】初心者向け爆速ブログ作成ハンズオン

- URL: https://kt-tech.blog/blogs/kqhwvv8kw
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-12-21
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js

## この記事でわかること

- Next.js（App Router）と microCMS でブログを一通り作るまでの手順
- microcms-js-sdk のクライアント定義と、一覧・詳細ページの実装
- API キーをブラウザに漏らさないための環境変数の命名
- TypeScript で process.env を渡すときの型エラーの避け方

## 前提

Node.js 18 以降。TypeScript / React を少し書いたことがあると進めやすいです。microCMS の無料プランと Vercel のアカウントが必要です。手順は Next.js 13.5 時点のものです。

## はじめに

今回は、【 Next.js×MicroCMS】初心者向け爆速ブログ作成ハンズオンというテーマで記事をシェアします。

初心者向けなので、緩く解説しながら進めていこうと思っています。

対象は、<strong>Next.js</strong>と<strong>microCMS</strong>で無料でブログを作ってみたい方や、<strong>WordPress</strong>や<strong>STUDIO</strong>などの今時の便利ツールを使いたくない、僕のような逆張りの方々です。わからないことは自分で調べられる人だと進めやすいと思います。

## 動作環境

### 端末

- PC : <strong>MacBook Air(M1,2020)</strong>
- RAM : <strong>8GB</strong>
- OS : <strong>macOS Monterey(ver12.1)</strong>

### 実行環境

- Node.js: <strong>ver.18</strong>以降

## 技術選定

- Language: <strong>TypeScript 5.0</strong>
- Library: <strong>React 18</strong>
- FW: <strong>Next.js 13.5</strong>（App Router を採用）
- CMS: <strong>microCMS</strong>
- CSS: <strong>TailwindCSS</strong>
- デプロイ先: <strong>Vercel</strong>

ページを表示するだけならReactだけでもいいのですが、今回はNext.jsを採用しました。（Vue,Nuxtを使わなかったのは、単純に自分が使ったことがないだけです😢）

microCMSを選んだ大きな理由は、クレジットカードなしで使えるので、まず使ってみたい初心者にとってハードルが低いことです。あとリファレンスが日本語なのと、コミュニティが存在していることが大きいです。もしもの時にとても心強いですね。

TailwindCSSを選んだ理由は単純で、Next.jsのプロジェクトに導入するのがすごく簡単だからです。（コードが汚くなるので個人的にはあまり好きではないですが...）

デプロイ先は、気軽にNext.jsプロジェクトをデプロイするならVercelかなって思ってます。ただ、今回使うのは<strong>Hobby</strong>という無料プランなので、このままでは広告をつけるなど収入を得るような使い方はできません。広告収益を狙っている方は、有料プランにするか、他のデプロイ先を検討してみてください。（Amplifyやcloudflare pagesが気になってる。）

## 実装手順

### プロジェクト作成

```bash
npx create-next-app my-tech-blog --typescript
```

### microCMSの設定

[microCMS](<https://microcms.io/>) にアクセスして、コンテンツ管理画面を作っていきます。アカウントがない方は適当に作成してください。

最初の画面では「<strong>一から作成する</strong>」を選びましょう。ここも便利な方を選ばないという<strong>逆張り精神</strong>を大切にしていきます。「サービスID」は他の誰かと同じIDになってはいけないので、ダメと言われたら適当に変更しましょう。サービスが作成できたら、一旦喜んでお茶を飲みましょう。

APIも<strong>逆張り精神</strong>を大切にして、「<strong>自分で決める</strong>」から作ります。名前を「<strong>ブログ</strong>」、エンドポイントを「<strong>blogs</strong>」、形式は「<strong>リスト形式</strong>」にして、スキーマとして「title」「body」を定義しておきます（別に自分と一緒じゃなくても問題ないです）。本当ならカテゴリやタグも追加すべきなのですが、やることが増えるので今回は割愛します。

あとはテストデータとしてブログをいくつか追加して、それぞれ右上の「<strong>公開</strong>」ボタンを押しておけばOKです。

### API_KEYの設定

プロジェクトのルートディレクトリに`.env.local`というファイルを作って、下記の記述を追加します。`SERVICE_DOMAIN`はAPIを作成するときに決めたドメイン名を、`API_KEY`はmicroCMSの管理画面の左サイドバーの「<strong>APIキー</strong>」から確認したものを入れてください。

```bash
SERVICE_DOMAIN=xxxxxxxxxxxx
API_KEY=xxxxxxxxxxxx
```

> **Tips**
>
> ここで `NEXT_PUBLIC_` を付けていないのはわざとです。付けるとビルド時にバンドルへ埋め込まれて、<strong>API キーがブラウザから丸見え</strong>になっちゃいます。下記の取得処理は全部 Server Component 側で走るので、このままで問題ないです。

### microcms-js-sdkの準備

`microcms-js-sdk`をinstallして、ルートディレクトリに作った`libs`フォルダの`client.ts`に、一覧取得と詳細取得用の処理も書いておきます。

```bash
npm install --save microcms-js-sdk
```

```typescript
import { createClient } from 'microcms-js-sdk';

export type Blog = {
    id: string;
    title: string;
    body: string;   
}

export const client = createClient({
    // 環境変数は string | undefined なので、ないときは早めに落とす
    serviceDomain: process.env.SERVICE_DOMAIN!,
    apiKey: process.env.API_KEY!,
});

export const getBlogs = async () => {
    const blogs = await client.getList<Blog>({ endpoint: "blogs" });
    return blogs;
}

export const getDetail = async (contentId: string) => {
    const blog = await client.getListDetail<Blog>({
        endpoint: "blogs",
        contentId,
    });
    return blog;
};
```

> **注意**
>
> `process.env.XXX` の型は `string | undefined` なので、TypeScript だとそのまま渡すと型エラーになります。上みたいに `!` を付けるのが手っ取り早いですが、本番では起動時に存在をチェックしておく（`if (!process.env.API_KEY) throw new Error(...)`）ほうが、あとで 401 の原因を探すより楽です。

### ブログ一覧を表示

`src/app`ディレクトリ配下に`blogs`フォルダを作成して、その配下に`page.tsx`を作成します。

```javascript
import Link from "next/link";
import { getBlogs } from "@/../libs/client";

export default async function StaticPage() {
    const { contents } = await getBlogs();
    if (!contents) {
      return <h1>No Contents</h1>;
    }
    return (
      <div>
        <ul>
          {contents.map((blog) => (
            <li key={blog.id}>
              <Link href={`/blogs/${blog.id}`}>{blog.title}</Link>
            </li>
          ))}
        </ul>
      </div>
    );
}
```

プロジェクトを起動して`/blogs`にアクセスし、自分が入力しておいたコンテンツのタイトルが出力されていたら問題ないです。

### ブログ詳細を表示

`src/app/blogs`ディレクトリ配下に`[blogId]`フォルダを作成して、その配下に`page.tsx`を作成します。Next.js 15 から `params` が Promise になったので、`await` で受け取っています。

```typescript
import { getDetail, getBlogs } from "@/../libs/client";

export async function generateStaticParams(){
  const { contents } = await getBlogs();
  const paths = contents.map((blog) => ({ blogId: blog.id }));
  return [...paths];
}

export default async function StaticDetailPage({
  params,
}: {
  params: Promise<{ blogId: string }>;
}) {
  const { blogId } = await params;
  const blog = await getDetail(blogId);
  return (
    <>
      <p>{blog.title}</p>
      <div dangerouslySetInnerHTML={{ __html: `${blog.body}` }} />
    </>
  )
}
```

> **注意**
>
> `dangerouslySetInnerHTML` は名前のとおり、渡した HTML をそのまま実行させる書き方です。自分しか書かない CMS なら実際は問題にならないですが、<strong>他人が入力できるコンテンツはここに流さない</strong>でください。不安なら `sanitize-html` などを一回通しておきましょう。

### レイアウトを整える

取得したHTML(blog.body)にはmicroCMS側で任意のclassやstyleをつけられないので、こっちでCSSを追加して対応します。どうせならダークモードにも対応しようと思い、<strong>デザイントークン</strong>を採用しています。

ここは個人で自由にCSSやclassを変えてしまって問題ないので、遊んでみてください。

### デプロイ

VercelとGitHubリポジトリを連携してデプロイします。

Vercelの「<strong>Add New</strong>」→「<strong>Project</strong>」から、作成したリポジトリを「<strong>Import</strong>」します。「<strong>Environment Variables</strong>」には`.env.local`に追加した内容をそのまま入れます。keyとvalueを記入したら右の「<strong>Add</strong>」ボタンを押さないと追加されないので気をつけましょう（入力しただけではダメです）。あとは「<strong>Deploy</strong>」を押して、二分ほど待てば完了です。

## 参考リンク

- [Next.js と microCMS で Jamstack ブログを作る（microCMS 公式）](<https://blog.microcms.io/microcms-next-jamstack-blog/>)

## おわりに

今回はブログを作成していくところまでを自分の方で担当しました。

ベースはできたと思うので、ここからどうアレンジしていくかは皆様にお任せいたします！

就活用の自己紹介サイトにするのもよし、ブログとして本格運営するのもよしです。

> **メモ**
>
> <strong>後日談</strong>: この手順で作ったブログが、今この記事を載せている [kt-tech.blog](<http://kt-tech.blog/>) です。その後 CMS を microCMS から Notion API に乗り換えました。移行の経緯は [microCMSからNotion APIへブログCMSを完全移行する](<https://kt-tech.blog/blogs/microcms-to-notion-api-migration>) に書いてます。
