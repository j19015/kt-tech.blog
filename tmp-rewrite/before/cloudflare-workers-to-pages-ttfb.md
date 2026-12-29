# 【設計】Cloudflare Workers→Pages出戻り記 — OpenNextのTTFBが遅すぎた話

- URL: https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-20
- 最終更新: 2026-12-25
- カテゴリ: 設計
- タグ: Cloudflare, Next.js

## この記事でわかること

- Cloudflare Pages（CDN直接）と Workers（Worker経由）で TTFB にどれだけ差が出たかの実測値
- 「SSG が使える = 速い」とは限らない理由
- Pages → Workers → Pages と戻すときに実際に必要だった作業

## 前提

Next.js App Router / Cloudflare へのデプロイ経験。なおこれは 2026年3月時点の判断で、現在は next-on-pages が非推奨・Pages がメンテナンスモードになっています（本文冒頭の注記を参照）

> 📌 <strong>概要</strong>: Cloudflare Pages（Edge Runtime）の制約が厳しくてOpenNext経由でCloudflare Workersに移行したんですが、TTFBが3-6秒と遅すぎて結局Pagesに出戻りした、という判断の記録です。それぞれのメリット・デメリットと、移行・出戻りの具体的な手順も残しておきます。

> **注意**
>
> <strong>これは 2026年3月時点の判断記録です。現在は前提が変わっています。</strong>
>
> - <strong>`@cloudflare/next-on-pages`</strong><strong> は非推奨</strong>になり、Cloudflare は OpenNext アダプタへの移行を案内しています
> - <strong>Cloudflare Pages は事実上メンテナンスモード</strong>で、新機能は Workers 側にのみ入ります
>
> なので、この記事の結論（Pages に戻す）は<strong>今の推奨とは逆</strong>です(ちょっと複雑な気持ち)。ただ、下記の計測値と「<strong>SSG が使える = 速いとは限らない</strong>」という学びは、どっちを選ぶにしても使えると思います。これから新しく選ぶなら <strong>Workers + OpenNext</strong> を検討してみてください。
>
> <strong>追記（2026年12月）</strong>: このブログも、12月3日に Workers（OpenNext）へもう一度移しました。SSG をやめて、Workers Caching でキャッシュする形に変えています。移した理由と計測の結果は「[一度やめた Cloudflare Workers に、もう一度ブログを移した](<https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again>)」に書いています。

## はじめに

Notion APIをCMSにした技術ブログをCloudflare Pagesで運用していたんですが、Edge Runtimeの制約に結構悩まされていました。

`@opennextjs/cloudflare`を使えばWorkers上でNode.js互換モードで動いて、SSGも使えると知ったので、移行してみることにしました。ただ、結果的にはPagesに戻すことになりました...笑

## 1. なぜWorkersに移行したか

### Pages (Edge Runtime) の制約

- `export const runtime = 'edge'` が全動的ルートに必須
- `crypto`, `fs`, `path` 等のNode.js APIが使えない
- `@notionhq/client`が`crypto`依存で動かない
- `cheerio`等のNode.js依存パッケージも動かない
- `generateStaticParams()`が使えず、SSG不可

### Workers (OpenNext) の魅力

- Node.js互換モードでnpmパッケージがそのまま動く
- `generateStaticParams()` + SSGが使える
- ISRもサポート

これはもう移行するしかない、と思いました。

## 2. Workers移行でやったこと

### セットアップ

```bash
npm install @opennextjs/cloudflare wrangler esbuild
```

### 設定ファイル

```typescript
// open-next.config.ts
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
export default defineCloudflareConfig({});
```

そして `wrangler.toml` の設定:

```toml
# wrangler.toml
name = "my-blog"
main = ".open-next/worker.js"
compatibility_date = "2025-03-14"
compatibility_flags = ["nodejs_compat"]
```

### SSG対応

`generateStaticParams()`で全ページを静的生成して、ビルド時に全記事のHTMLを作っておく形にしました。

### 有料プランが必要

Workersの無料プランはCPU時間が10msまでです。Next.jsのSSRは普通にそれを超えるので、<strong>&#36;5/月の有料プラン</strong>にアップグレードしました。

## 3. Workersの問題点 — TTFBが遅すぎた

### 計測結果

| ページ | Workers (OpenNext) | 期待値 |
| --- | --- | --- |
| TOP | 3.2s | &lt;0.5s |
| 記事詳細 | <strong>5.8s</strong> | &lt;1s |
| 記事一覧 | 4.1s | &lt;1s |

SSGで全ページを静的生成しているはずなのに、TTFBが3-6秒もかかっていました。う〜ん謎。

### 原因分析

- WorkersはSSG生成済みHTMLもWorker経由で返す（CDN直接ではない）
- Workerのコールドスタート時間がかかる
- Notion APIのレート制限でビルド中に503エラーが多発
- 結果的にSSGとして機能しない記事が多数あった

> **ポイント**
>
> <strong>正直、この2つは分けて考えるべきでした。</strong>上2つは Workers のアーキテクチャの話なんですが、<strong>下2つは「ビルド時に Notion API が 503 を返していて、そもそも SSG が成り立っていなかった」という別の問題</strong>です。後者はリトライやビルド時のレート制御で直せた可能性もあるので、<strong>「Workers だから遅い」と言い切るなら、ここをちゃんと切り分けておくべきでした</strong>。

> ⚠️ <strong>教訓</strong>: SSGが使える = 速い、とは限らないです。Workersは静的ファイルもWorker経由で返すので、CDNから直接返すPagesより遅くなることがあります。

## 4. Pagesに戻した手順

### コード変更

1. 全動的ルートに `export const runtime = 'edge'` を追加
1. `generateStaticParams()` を全削除（Edge Runtimeと非互換）
1. `@opennextjs/cloudflare`, `esbuild` を削除
1. `@cloudflare/next-on-pages` を再インストール
1. `open-next.config.ts`, `wrangler.toml` を削除
1. Next.js 16→15.1.0にダウングレード（v16はTurbopack強制でEdgeビルド非互換）

### インフラ変更

1. Cloudflare Workersスクリプトを削除
1. 新規Pagesプロジェクトを作成
1. DNSのCNAMEレコードをPages向けに変更
1. Pagesに`nodejs_compat`フラグと環境変数を設定
1. CI/CDをPagesデプロイに更新

## 5. Pages出戻り後のTTFB

| ページ | Workers | Pages + Cache Rule |
| --- | --- | --- |
| TOP | 3.2s | 0.07s |
| 記事詳細 | 5.8s | <strong>0.064s</strong> |
| 記事一覧 | 4.1s | <strong>0.073s</strong> |

Pages + CDN Cache Ruleの組み合わせで、Workersより圧倒的に速くなりました！

## 6. 結論: どちらを選ぶべきか

| 要件 | Pages | Workers (OpenNext) |
| --- | --- | --- |
| 静的サイトのTTFB | <strong>◎</strong> CDN直接 | △ Worker経由 |
| SSRのTTFB | ○ + Cache Rule | △ コールドスタート遅い |
| Node.js API | ❌ 使えない | <strong>◎</strong> 使える |
| SSG | ❌ Edgeと非互換 | <strong>◎</strong> 対応 |
| npmパッケージ互換性 | △ 制約あり | <strong>◎</strong> 高い |
| コスト | <strong>◎</strong> 無料 | ○ &#36;5/月 |
| CDNキャッシュ | <strong>◎</strong> Cache Ruleで強力 | △ 制御しづらい |

<strong>個人ブログ・コンテンツサイト</strong>: 当時の自分のおすすめはPages + Cache Ruleでした。CDNから直接返ってくるので、とにかく速いです。

<strong>複雑なアプリケーション</strong>: Node.js APIやISRが必要なら、Workers (OpenNext)の方が向いていると思います。

## Tips

- <strong>Pagesの一番の弱点「SSGが使えない」はCache Ruleで補えます。</strong> 実質的に同じくらいの効果が出ます
- <strong>Workersの有料プラン(&#36;5/月)は、解約しても期間が終わるまでは使えます。</strong>
- <strong>DNSのCNAMEを変えたあとは、ネガティブキャッシュ（最大30分）に気をつけてください。</strong> 携帯や別のDNSを使っている人からはアクセスできない時間帯が出ます

## 参考リンク

- [OpenNext Cloudflare](<https://opennext.js.org/cloudflare>)
- [@cloudflare/next-on-pages](<https://github.com/cloudflare/next-on-pages>)
- [Cloudflare Pages vs Workers](<https://developers.cloudflare.com/pages/functions/>)
- [Next.js アプリを OpenNext で Cloudflare Workers にデプロイする（別記事）](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>)
- [Cloudflare Pages × Next.js のSSR応答を66倍高速化した全記録（別記事）](<https://kt-tech.blog/blogs/cloudflare-pages-ssr-66x-speedup>)

## まとめ

- OpenNextはNode.js互換なのが魅力ですが、Worker経由のTTFBがボトルネックになりました
- PagesはCDNから直接返すので、静的コンテンツは圧倒的に速いです
- SSGがなくても、Cache Ruleで実質的に同じくらいの効果は出せます
- 「とりあえずSSGにしたい」だけでWorkersに移るのは、ちょっと危ないかもです
- 移行する前に、実際のTTFBを測ってから判断するのが大事だと思います
