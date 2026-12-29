# 【Next.js】検索結果にサムネイル画像を設定する方法

- URL: https://kt-tech.blog/blogs/pm2pn03hj2wx
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-09-09
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js

## この記事でわかること

- Next.js の metadata の other を使って、任意の meta タグを head に出す方法
- thumbnail タグが実際に効く範囲（プログラマブル検索エンジン向け）
- 通常の検索結果や SNS カードに画像を出すなら og:image を使うという使い分け

## 前提

Next.js（App Router）で metadata をエクスポートできる構成であること。

## 概要

この記事ではNext.jsで作成したサイト、アプリケーションにサムネイル画像を設定する方法について説明をします。

wordpressなどを使ったサムネイル画像の設定方法はすぐに見つかったのですが、Next.jsの場合の設定方法についてはすぐに見つからなかったので共有します。

## Webブラウザにおけるサムネイル画像とは

下記の画像のようにページ説明の右側に出す画像のことです。

他のページとの差別化を図ったりそのページにどんな情報があるのか視覚的にわかりやすくなります。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/cm0v7s6b200003b6s5miexxz1.png)

## 実装方法

layout.tsxや各page.tsxにてmetaDataのotherに下記のように指定してあげるだけです。

```typescript
export const metadata: Metadata = {
  other: {
    thumbnail: 'サムネイル画像のURL',
  },
};
```

## 確認方法

検証ツールなどでHTMLのheadタグの中に `thumbnail` と書いてあるmetaタグがあれば問題ないと思います。

念の為metaタグのリンクに遷移し、画像が表示できるところまで確認しておくとなお良いと思います。

## 補足: thumbnail が効く範囲

> **注意**
>
> <strong>この </strong><strong>`thumbnail`</strong><strong> メタタグは、Google のプログラマブル検索エンジン（旧カスタム検索）向けの仕組みみたいです。</strong>(書いた当時は知らなかったです...)サイト内検索を Google のエンジンで作っている場合はこれでサムネイルを指定できるんですが、<strong>通常の Google 検索結果や Discover のサムネイルは、</strong>[<strong>schema.org</strong>](<http://schema.org/>)<strong> の構造化データと </strong><strong>`og:image`</strong><strong> が使われます</strong>。X や Slack とかに URL を貼ったときのカード画像も `og:image` です。

いわゆる「シェアしたときに出る画像」を設定したいなら、Next.js の metadata では `openGraph` を使えばOKです。`other` の `thumbnail` と併用しても問題ないです。

```javascript
export const metadata: Metadata = {
  openGraph: {
    title: 'ページタイトル',
    description: 'ページの説明',
    images: [{ url: 'サムネイル画像のURL', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
  },
};
```

> **Tips**
>
> `og:image` の URL は<strong>絶対パス</strong>じゃないとダメです（`/ogp.png` みたいな相対パスは読まれません）。Next.js では `metadataBase` を設定しておけば、相対パスで書いても勝手に絶対 URL に展開してくれます。地味に便利です。

## まとめ

方法が意外と楽な割にネット上に情報が少なかったので困りました。

- `metadata` の `other` に書けば、任意の meta タグを head に出せる
- `thumbnail` が効くのは<strong>プログラマブル検索エンジン</strong>。通常の検索結果や SNS のカードは `og:image`
- `og:image` の URL は絶対パス。Next.js なら `metadataBase` を先に設定しておく

layout.tsx などに meta タグを直接埋め込んでも良いのですが、そうすると各ページごとにサムネイル画像を変えたいとき、head じゃない部分で meta タグを書くことになってしまうので記述が変になります。metadata 経由なら page ごとに自然に分けられるので、今回の方法は覚えておこうと思います。

## 参考リンク

- [Next.js: Metadata オブジェクト](<https://nextjs.org/docs/app/api-reference/functions/generate-metadata>)
- [Programmable Search Engine: Thumbnails](<https://support.google.com/programmable-search/answer/2633150>)
