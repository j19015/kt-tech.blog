# 【Next.js】Google Analytics4を導入してみた

- URL: https://kt-tech.blog/blogs/t0xx4djphp
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-10-20
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Next.js

## この記事でわかること

- Next.js（App Router）に GA4 を自前のコンポーネントで入れる手順と、その仕組み
- クライアント遷移でもページビューを送るために usePathname / useSearchParams を使う理由
- Next.js 15 以降でこのコンポーネントがビルドを止める理由と、Suspense で囲う対処
- 現在は公式の @next/third-parties を使うのが早いということ

## 前提

Next.js（App Router）のプロジェクトがあり、Google Analytics のアカウントを作れること。本文の手順は Next.js 13 時点のものです（Next.js 15 以降の注意点は本文の警告を参照）。デプロイ先として Vercel を想定しています。

## はじめに

こんにちは！Web系の企業に勤務し、地方からフルリモート勤務をしている@takakouと申します

今回は、<strong>【Next.js】Google Analytics4を導入してみた</strong> というテーマで記事をシェアします！

記事執筆は未熟者で、至らない点もあるかと思いますが、皆さんのコメントやフィードバックをお待ちしています！

> **ポイント**
>
> <strong>2026年時点の補足</strong>: Next.js 14 以降は、公式の [`@next/third-parties`](<https://nextjs.org/docs/app/guides/third-party-libraries>) に GA 用のコンポーネントが入っています。`npm i @next/third-parties` して `<GoogleAnalytics gaId="G-XXXXXXXXXX" />` を layout に置くだけで済むので、この記事みたいな手書きのコンポーネントはいらないです。<strong>これから入れるならそっちを使うのが早いと思います。</strong>下記は仕組みを知りたいときや、自前で制御したいとき用の手順として読んでもらえればです。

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

## Google Analytics とは

情報について chatGPT に聞いてみました(最近課金したので使ってみたくてですね...)

Google Analytics は、Google が提供するウェブ解析ツールです。ウェブサイトやモバイルアプリのユーザーの行動を詳しく分析できます。主な機能は下記のとおりです。

- <strong>トラフィック分析</strong>: 

どのような経路でユーザーがサイトにアクセスしてきたか、例えば検索エンジン、リファラーサイト、直接アクセスなどの情報を取得することができます。

- <strong>ユーザーの行動分析</strong>:

ユーザーがサイト内でどのページを訪れたか、どのページでどれくらいの時間を過ごしたか、どのページで離脱したかなどの情報を分析することができます。

- <strong>ユーザーのデモグラフィック情報</strong>: 

年齢、性別、地域などのユーザーの基本的なデモグラフィック情報を取得することができます。

- <strong>コンバージョンの追跡</strong>: 

オンラインストアや広告キャンペーンの成果を測定するためのツールとして、コンバージョン（目標達成）の追跡機能があります。

- <strong>カスタムレポート</strong>:

ユーザーのニーズに合わせてカスタムレポートを作成することができます。

## 実装手順

### Google Analytics 側の設定

[Google Analytics の設定手順（Xserver）](<https://www.xserver.ne.jp/bizhp/how-to-set-up-google-analytics/>) を見ながら設定をしていただき、計測タグの ID をメモしておきます。`G-XXXXXXXXXX` みたいなのが設定完了後に出てくるはずです。

### gtag の型定義を install

```bash
npm i -D @types/gtag.js
```

### .env.local に定義

```javascript
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX
```

> **注意**
>
> `NEXT_PUBLIC_` を付けた環境変数は<strong>ビルド時にバンドルへ埋め込まれ、ブラウザから丸見え</strong>になります。GA の計測 ID は公開されても問題ない値なのでこれでいいんですが、API キーの類はここに入れないでください。

### libs/gtag.ts を作成

```typescript
export const GA_TAG_ID = process.env.NEXT_PUBLIC_GA_ID || "";

export const IS_GATAG = GA_TAG_ID !== "";

export const pageview = (path: string) => {
  window.gtag("config", GA_TAG_ID, {
    page_path: path,
  });
};
```

### コンポーネントを作成

```typescript
"use client";

import { usePathname, useSearchParams } from "next/navigation";
import Script from "next/script";
import { useEffect } from "react";
import { IS_GATAG, GA_TAG_ID, pageview } from "@/../libs/gtag";

const GoogleAnalytics = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!IS_GATAG) {
      return
    }
    const query = searchParams.toString()
    const url = query ? `${pathname}?${query}` : pathname
    pageview(url)
  }, [pathname, searchParams])

  return (
    <>
      <Script
        strategy="lazyOnload"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_TAG_ID}`}
      />
      <Script id="gtag-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_TAG_ID}', {
            page_path: window.location.pathname,
          });
        `}
      </Script>
    </>
  );
};

export default GoogleAnalytics;
```

> **重要**
>
> <strong>Next.js 15 以降はこのままだとビルドが通りません。</strong>`useSearchParams` を使うコンポーネントは <strong>Suspense 境界で囲うのが必須</strong>になりました。GA は全ページ共通の layout に置くため、これを見落とすと<strong>サイト全体のビルドが止まります</strong>。具体的な踏み抜け方は [Next.js 13→16 アップグレードの全記録](<https://kt-tech.blog/blogs/nextjs-13-to-16-upgrade>) に書いています。

### layout.tsx で読み込み

```javascript
import { Suspense } from 'react'
import GoogleAnalytics from '@/components/GoogleAnalytics/GoogleAnalytics'

<html lang="ja">
  <head>
    <Suspense fallback={null}>
      <GoogleAnalytics/>
    </Suspense>
  </head>
  <body>
    <div>
      <Header/>
      <div className='m-1 mt-5 rounded-lg'>
        {children}
      </div>
      <Footer/>
    </div>
  </body>
</html>
```

### Vercel で環境変数を設定

Vercel のプロジェクト設定で `NEXT_PUBLIC_GA_ID` を環境変数として定義し、値も入れておきます。

### 反映を確認

デプロイをし直し、少しサイトを操作した後にGoogle Analyticsの画面を見にいきましょう。GoogleAnalyticsの画面が設定のような画面から切り替わり、計測画面になっていればOKです。

> **Tips**
>
> レポートへの反映には長くて 48 時間かかる場合があるみたいなので、気長に待ちましょう。ただ<strong>「リアルタイム」レポートは即時に入る</strong>ので、正しく入ったかを確かめるならそっちを見るのが早いです。

## 参考リンク

- [Next.js 13 で Google Analytics を導入する（Qiita）](<https://qiita.com/ruiiixiii/items/2f3e3497d13ec804eb40>)
- [Next.js: Third Party Libraries](<https://nextjs.org/docs/app/guides/third-party-libraries>)

## おわりに

GoogleAnalyticsの設定がとても簡単だったので驚きました。

とりあえず今回は設定を計測されるか試してみたいだけだったのでここで終わります。

間違っている点等ありましたら指摘いただけると嬉しいです！
