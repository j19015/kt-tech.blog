# 【Next.js】FontAwesomeを導入してアイコンを表示してみよう！

- URL: https://kt-tech.blog/blogs/qls3z-k8m
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-10-07
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Next.js

## この記事でわかること

- Next.js アプリに Font Awesome を入れるのに必要なパッケージと、それぞれの役割
- layout.tsx で config.autoAddCss = false をする理由（アイコンが巨大化するチラつきを止める）
- 使いたいアイコンの探し方と、Global import / Individual import の使い分け

## 前提

Next.js と React に普段から触れていること。手順は Next.js 13（App Router）時点のものですが、パッケージ構成と設定の考え方は現行バージョンでも同じです。

## はじめに

こんにちは！Web系の企業に勤務し、地方からフルリモート勤務をしている@takakouと申します

今回は、「<strong>【Next.js】FontAwesomeを使ってみよう！</strong>」というテーマで記事をシェアします！

この記事を執筆しようと思った経緯としては、私自身が <strong>Next.jsアプリケーション</strong>に<strong>FontAwesome</strong>を導入する記事が古いものが多いなと思ったからです。

そこで、同じ疑問を持つ方の解消ができればと思い執筆しました

記事執筆は未熟者で、至らない点もあるかと思いますが、皆さんのコメントやフィードバックをお待ちしています！

## 動作環境

記事執筆時の環境です。

### 端末

- PC : <strong>MacBook Air (M1, 2020)</strong>
- RAM : <strong>8GB</strong>
- OS : <strong>macOS Monterey(ver12.1)</strong>

### バージョン

- Next.js : <strong>13.4.19</strong>
- React : <strong>18.2.0</strong>
- npm : <strong>9.8.1</strong>

## FontAwesomeとは

前提知識として<strong>FontAwesome</strong>について軽く説明をします。

<strong>Font Awesome</strong>とは、Webサイトにアイコンフォントを簡単に表示させることができるWebサービスです。

提供されているアイコンフォントは商用利用可能となっていますので、個人開発されているWebサイトやブログに導入できます。

また、Font Awesomeのアイコンフォントはサイズ・色の変更ができるだけでなく、サイズを大きくしても画質が悪くならないといったメリットがあります。

参考: [Font Awesome とは（ラクス開発ブログ）](<https://tech-blog.rakus.co.jp/entry/20220127/fontawesome>)

## 導入手順

> **ポイント**
>
> 下記の手順は [Font Awesome 公式の React 向けリファレンス](<https://fontawesome.com/docs/web/use-with/react/>) を参考にしています。

### fontawesome-svg-coreをinstallする

こちらは有料プラン、無料プラン問わず必要なコマンドになりますので実行してください。

```bash
npm i --save @fortawesome/fontawesome-svg-core
```

### プラン別のアイコンパッケージ

> **注意**
>
> 加入しているプラン別に実行コマンドが違います。今回は登録不要な <strong>Free Plan</strong> で設定を行います。

<strong>Free Plan</strong>

```bash
npm i --save @fortawesome/free-solid-svg-icons
npm i --save @fortawesome/free-regular-svg-icons
npm i --save @fortawesome/free-brands-svg-icons
```

<strong>Pro Plan</strong>

もし Pro プランに加入されていて、そちらを使ってみたい方は、[パッケージの認証設定（公式）](<https://fontawesome.com/docs/web/setup/packages#configure-access>) を参考に設定をしてみてください。

### React Componentを追加

```bash
npm i --save @fortawesome/react-fontawesome@latest
```

### layout.tsxに記述を追加

```javascript
import { config } from '@fortawesome/fontawesome-svg-core'
import '@fortawesome/fontawesome-svg-core/styles.css'
config.autoAddCss = false
```

> **Tips**
>
> `config.autoAddCss = false` は、Font Awesome が実行時に `<style>` を自動で差し込むのを止める設定です。これを入れずに CSS を自分で import すると、ページ読み込み直後に<strong>アイコンが巨大化してから縮む</strong>チラつきが起きるみたいです。

### 使いたいアイコンを検索

Free で使えるアイコンを [Font Awesome の検索ページ（Free 絞り込み済み）](<https://fontawesome.com/search?o=r&m=free>) から探します。

<strong>探し方</strong>

- 検索窓に自分が使いたいアイコン、例えばノートの絵文字なら <strong>note</strong>、家の絵文字なら <strong>home</strong> のように入れましょう。非同期で検索が行われるので検索ボタンとかは探さなくて大丈夫です。
- ヒットしたものから使いたいものを選んでクリックします。
- コードブロックの言語選択欄からReactを選択しましょう。
- <strong>Global import</strong> のコードをコピーしておいてください。
- <strong>Individual import</strong> の記述もコピーしておきましょう。

### アイコンを使いたいページに記述を追加

今回使うアイコン（`fa-house`）は、先ほどコピーした <strong>Global import</strong> のコードから `solid` に含まれていることがわかります。

```typescript
<FontAwesomeIcon icon="fa-solid fa-house" />
```

コピーしておいた <strong>Individual import</strong> の記述に加え、最初に install した `@fortawesome/free-solid-svg-icons` パッケージの中から `faHouse` を import しておきます。

```typescript
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faHouse } from '@fortawesome/free-solid-svg-icons'

....

<FontAwesomeIcon icon={faHouse} />

....

```

> **注意**
>
> <strong>アイコンによって含まれるパッケージが違うので注意してください。</strong>`solid` にないアイコンを `free-solid-svg-icons` から import しようとすると、型エラーにはならずに<strong>実行時にアイコンが出ない</strong>だけになるので、検索ページでどのスタイルに入っているかを先に見ておくのがおすすめです。

ブラウザ上にアイコンが表示されていれば問題なしです！

## 参考リンク

- [Font Awesome: Use with React（公式）](<https://fontawesome.com/docs/web/use-with/react/>)
- [Font Awesome アイコン検索](<https://fontawesome.com/search?o=r&m=free>)

## おわりに

今回の記事では、 <strong>Next.jsアプリケーションにFontAwesome</strong> を導入する方法について説明しました

もし興味を持っていただけましたら、ぜひ他の記事も読んでいただけるとうれしいです！

(最後に、気づいた方もいらっしゃると思うのですが、絵文字を入れるのは苦手なので、文章に沿った絵文字を挿入するのに、ChatGPTを利用させていただきましたが、いかがでしたでしょうか。不快に思われた方がいたら申し訳ございません)
