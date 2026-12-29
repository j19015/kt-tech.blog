# 【Rails6】 既存AppにTailwindCSSを導入しよう!

- URL: https://kt-tech.blog/blogs/y6p4tg2ru0p0
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-10-07
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築

## この記事でわかること

- tailwindcss-rails gem を使って、既存の Rails アプリに Tailwind を後から入れる手順
- install で自動生成される3つのファイルが、それぞれ何をしているのか
- bin/dev がない Rails 6 で watch をどう走らせるか

## 前提

Rails アプリをローカルで起動できること。手順は Rails 6.1 / Tailwind CSS v3 時点のものです（v4 での変更点は本文冒頭の注記を参照）。

## 概要

TailwindCSSをRailsに導入する方法について言及していきます。

> **ポイント**
>
> <strong>この記事は Tailwind CSS v3 時点の手順です。</strong>v4（2025年1月）で設定方法が結構変わっていて、`tailwind.config.js` を使わず CSS の `@theme` でテーマを書く形になりました。`tailwindcss-rails` も v4 対応版が出ています。gem を入れて `rails tailwindcss:install` を叩くという<strong>大まかな流れは同じ</strong>ですが、生成されるファイルの中身は下記とは違うので注意です。

## 動作環境

### 端末

- PC : <strong>MacBook Air(M1,2020)</strong>
- RAM : <strong>8GB</strong>
- OS : <strong>macOS Monterey(ver12.1)</strong>

### バージョン

- Ruby : <strong>3.1.2</strong>
- Rails : <strong>6.1.7</strong>

## 導入手順

> **ポイント**
>
> 下記の手順は [Tailwind CSS 公式の Ruby on Rails ガイド](<https://tailwindcss.com/docs/guides/ruby-on-rails>) を参考にしています。

### Gemfileに記述を追加

```ruby
gem 'tailwindcss-rails'
```

### bundle install

```bash
bundle install
```

### TailwindCSSをinstall

```bash
rails tailwindcss:install
```

### 生成されたファイルの確認

基本的にファイルが自動生成されて記述も追加されますが、念のため確認をします。まずはテーマやプラグインを弄るファイルです。

```javascript
const defaultTheme = require('tailwindcss/defaultTheme')

module.exports = {
 content: [
   './public/*.html',
   './app/helpers/**/*.rb',
   './app/javascript/**/*.js',
   './app/views/**/*.{erb,haml,html,slim}'
 ],
 theme: {
   extend: {
     fontFamily: {
       sans: ['Inter var', ...defaultTheme.fontFamily.sans],
     },
   },
 },
 plugins: [
   require('@tailwindcss/forms'),
   require('@tailwindcss/aspect-ratio'),
   require('@tailwindcss/typography'),
   require('@tailwindcss/container-queries'),
 ]
}
```

次はビルド元になる CSS です。自分で書くスタイルもここに足していけばOKです。

```javascript
@tailwind base;
@tailwind components;
@tailwind utilities;
```

最後に、レイアウトにスタイルシートの読み込みが追加されているはずです。

```javascript
<%= csrf_meta_tags %>
<%= csp_meta_tag %>

<%= stylesheet_link_tag "tailwind", "inter-font", "data-turbo-track": "reload" %>

<%= stylesheet_link_tag 'application', media: 'all', 'data-turbolinks-track': 'reload' %>
<%= javascript_pack_tag 'application', 'data-turbolinks-track': 'reload' %>
```

### アプリケーション再起動

アプリケーションを起動中のままの人は再起動してください。CSS が build されるので、再起動後には TailwindCSS が問題なく適用できるはずです。

```bash
bin/dev
```

> **注意**
>
> <strong>`bin/dev`</strong><strong> がない場合。</strong>`bin/dev`（と `Procfile.dev`）は Rails 7 以降の仕組みで、Rails 6 のアプリには存在しないことがあります。その場合は<strong>ターミナルを 2 つ開いて</strong>、片方で `rails tailwindcss:watch`、もう片方で `rails s` を走らせればOKです。watch を忘れると、クラスを追加しても CSS が再生成されずに「あれ、効かない...」ってなるので注意です。

### classを適用

あとは自分が使いたい TailwindCSS の class を適用させていくだけです。[公式リファレンス](<https://tailwindcss.com/>) で自分が適用したい class を調べて実装してみましょう。

## 参考リンク

- [Tailwind CSS 公式: Ruby on Rails ガイド](<https://tailwindcss.com/docs/guides/ruby-on-rails>)
- [tailwindcss-rails（GitHub）](<https://github.com/rails/tailwindcss-rails>)

## おわりに

今回の記事では、<strong>既存のアプリケーションに TailwindCSS を導入する</strong>方法について説明しました

もし興味を持っていただけましたら、ぜひ他の記事も読んでいただけるとうれしいです！

(最後に、気づいた方もいらっしゃると思うのですが、絵文字を入れるのは苦手なので、文章に沿った絵文字を挿入するのに、ChatGPTを利用させていただきましたが、いかがでしたでしょうか。不快に思われた方がいたら申し訳ございません)
