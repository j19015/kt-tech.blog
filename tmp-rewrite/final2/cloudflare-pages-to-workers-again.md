# 【設計】一度やめた Cloudflare Workers に、もう一度ブログを移した

- URL: https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-03
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Cloudflare

## この記事でわかること

- 一度 Pages に戻した構成を、なぜもう一度 Workers（OpenNext）に移したのか
- 前回の TTFB の遅さを繰り返さないために変えたこと（SSG をやめる、Workers Caching）
- 移行でつまずいたところ（/_next/static のキャッシュ、Lighthouse の TTI、ドメインの付け替え）
- 移行前後の PageSpeed Insights の計測結果

## 前提

Next.js App Router / Cloudflare Pages または Workers へのデプロイ経験。前回の判断は「Cloudflare Workers→Pages出戻り記」を参照

## 概要

このブログの配信を、Cloudflare Pages から Cloudflare Workers（OpenNext）に移しました。

Workers への移行は今回が2回目です。2026年3月に一回 Workers に移したんですが、表示が遅すぎて Pages に戻してます。そのときの判断は「[Cloudflare Workers→Pages出戻り記](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>)」にまとめています。

この記事では、一回やめた構成になんでもう一度移したのかをまとめたいと思います。前回と何を変えたか、移してみてどうだったかもあわせて書いておきます。

## 対象者

対象者は下記のような方々になります。

- Cloudflare Pages（@cloudflare/next-on-pages）で Next.js を動かしている方
- next-on-pages の非推奨化で、移行先を迷っている方
- 前回の出戻り記を読んで、Workers に移すのをためらっている方

## 動作環境

| 項目 | 移行前 | 移行後 |
| --- | --- | --- |
| Next.js | 15.5（App Router） | 15.5（App Router） |
| アダプター | @cloudflare/next-on-pages 1.13 | @opennextjs/cloudflare 1.20 |
| 配信先 | Cloudflare Pages | Cloudflare Workers |
| ランタイム | Edge Runtime | Node.js 互換（nodejs_compat） |
| プラン | Workers 有料プラン（月5ドル） | Workers 有料プラン（月5ドル） |

## 3月に一度やめた話

3月に Workers へ移したのは、Pages の Edge Runtime の制約が結構厳しかったからです。Notion の SDK とか、Node.js の API に頼るパッケージが Edge Runtime だと動かなかったんですよね。そのあたりの詰まりどころは「[Cloudflare Pages → Workers 移行で遭遇したEdge Runtime問題集](<https://kt-tech.blog/blogs/cloudflare-edge-runtime-issues>)」に書いています。

OpenNext を使うと、Workers の上で Node.js 互換のまま Next.js が動きます。SSG も使えるので、せっかくならと全記事をビルド時に生成する構成にしました。手順は「[OpenNext でNext.js SSGサイトをCloudflare Workersにデプロイする完全ガイド](<https://kt-tech.blog/blogs/opennext-nextjs-ssg-cloudflare-workers>)」に残っています。

ところが、TTFB を測ってみたら下記のような結果でした...

| ページ | Workers（OpenNext） | Pages + Cache Rule |
| --- | --- | --- |
| トップ | 3.2秒 | 0.07秒 |
| 記事 | 5.8秒 | 0.064秒 |
| 記事一覧 | 4.1秒 | 0.073秒 |

SSG で生成した HTML も結局 Worker を通って返るので、CDN から直接返す Pages より遅くなってしまいました。なので Pages に戻して、Cache Rule で CDN にキャッシュさせる形にしました。この Cache Rule の設定は「[Cloudflare Pages × Next.js のSSR応答を66倍高速化した全記録](<https://kt-tech.blog/blogs/cloudflare-pages-ssr-66x-speedup>)」にまとめています。

ただ、8月に出戻り記を読み直したときに、原因を2つごちゃ混ぜにして書いていたことに気づきました。1つは Worker を経由する構造の話です。もう1つは、ビルド中に Notion API が503を返していて、そもそも SSG が成り立っていなかった記事が多かったという話です。後者はリトライとかで直せた可能性もあって、正直「Workers だから遅い」とは言い切れない状態でした(ちょっと恥ずかしい)。

## もう一度 Workers に移した理由

理由は下記の3つです。

### next-on-pages で Next.js を上げられない

Next.js のメジャー更新ができなくなったのが、一番大きな理由です。

@cloudflare/next-on-pages が対応する Next.js は 15.5.2 までです。このパッケージは npm で非推奨になっていて、移行先として OpenNext が案内されてます。このままだと Next.js 16 とかのメジャー更新がビルドできないので、さすがに移るしかないかなと思いました。

### Pages に新しい機能が入らない

Pages は事実上メンテナンスモードで、新しい機能は Workers 側にしか入らないみたいです。これは8月に出戻り記の冒頭へ注記として書いた内容です。なので3月に出した「個人ブログなら Pages」という結論は、この時点で割と見直しが必要になってました。

### 有料プランはもう払っている

前回の移行のときに、Workers の有料プラン（月5ドル）にはもう入っていました。記事の描画で CPU 時間を使うので、どのみちやめられないことも分かってます。この話は「[D1 と Turnstile で記事に「参考になった」ボタンを付けてみた](<https://kt-tech.blog/blogs/reactions-d1-turnstile>)」に書きました。

Workers の有料プランでは、Worker のサイズの上限が圧縮後 10MiB です。今回の Worker は圧縮後 2,203KiB だったので、上限の約2割に収まりました。リクエストも月1,000万件までは月額に含まれるので、追加の費用は出ない見込みです(個人ブログでそこまで行くことはまぁないです)。

## 前回と何を変えたか

同じ失敗を繰り返したくないので、前回とは構成を変えてます。

### SSG をやめて、リクエストのたびに描画する

前回は全記事を SSG で生成していましたが、今回は SSG をやめて、リクエストのたびに Notion から読んで描画するようにしました。

OpenNext は Edge Runtime に対応していないので、25ルートの指定を下記のように置き換えました。

```typescript
// 移行前
export const runtime = 'edge';

// 移行後
export const dynamic = 'force-dynamic';
```

これでビルドの時点で全記事を Notion から取る処理がなくなったので、前回のビルド中の503は今回の構成には関係なくなります。Notion への往復は、もともと入れていた Cache API のキャッシュで抑えてます。

### Cache Rule の代わりに Workers Caching を使う

前回の出戻り記では、Workers の CDN キャッシュを「制御しづらい」と書いていました。実際、Pages で使っていたゾーンの Cache Rule は Worker の応答には適用されないんですよね。

そこで今回は、Workers Caching を有効にしました。Worker の手前で応答をキャッシュしてくれる機能です。設定は wrangler.jsonc に1行足すだけなので、かなり楽でした。

```json
// wrangler.jsonc（抜粋）
{
  "name": "kt-tech-blog",
  "main": ".open-next/worker.js",
  "compatibility_flags": ["nodejs_compat", "global_fetch_strictly_public"],
  "cache": {
    "enabled": true
  }
}
```

キャッシュする期間は、Next.js 側で返している Cache-Control の s-maxage で決まります。トップは5分、記事と記事一覧は1時間です。キャッシュのキーには Worker のバージョンが入るので、デプロイするたびに作り直されます。

その代わり、Cache Rule で7日間持っていた頃よりは保持期間が短くなります。キャッシュが切れたあとの1回目だけは Worker が描き直すので、そこだけ表示が遅くなります。

ここに書いた期間は移した時点のものです。2026年12月29日時点では、どのページも5分を過ぎたら古いページをすぐ返して裏で描き直す形（最長7日）に変えています。デプロイしても、前のキャッシュを使い続ける設定にしました。

### 設定をリポジトリにまとめる

D1 のバインディングは wrangler.jsonc に書きました。Notion の API キーなどの秘密の値は、デプロイのたびに GitHub Actions が GitHub Secrets から Worker に入れます。前はダッシュボードで管理していたんですが、今はリポジトリを見れば設定が分かるようになりました。地味に嬉しいです。

## 移すときにつまずいたところ

### /_next/static のキャッシュが0秒になった

移したあとに見てみたら、JS とかの静的ファイルが Cache-Control: max-age=0 で返ってました。これだとブラウザが再訪問のたびに、ファイルが変わっていないかを毎回問い合わせることになります。

next-on-pages は /_next/static/ に1年の immutable を自動で付けてくれていたみたいです。OpenNext は付けてくれないので、public/_headers に自分で書きました。

```text
# public/_headers（抜粋）
/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
```

/_next/static/ のファイル名には中身のハッシュが入っています。なので、1年キャッシュしても古いファイルが残る心配はありません。

### PR の Lighthouse で TTI が8秒を超えた

PR ごとに、ビルドしたサイトを Lighthouse で測るチェックを入れています。移行の PR でこのチェックを回したら、TTI が8.2〜8.6秒になって、しきい値の8秒を超えてしまいました。

JS のファイルは移行前と名前も中身も同じだったので、正直最初は「なんで？」となりました。違っていたのは、プレビューのサーバーが HTML を圧縮しているかどうかでした。移行前の wrangler pages dev は gzip で返していましたが、OpenNext のプレビューは圧縮せずに返していました。

本番ではエッジが HTML を圧縮してくれます。なので、プレビューの前に小さな gzip のプロキシを置いて、Lighthouse はそっちを測るようにしました。しきい値は変えてないです。

### ドメインの付け替えは手作業

最後に、独自ドメインを Pages から Worker に付け替えました。Pages のプロジェクトから [kt-tech.blog](<http://kt-tech.blog/>) を外して、Worker の「ドメインとルート」に足します。

外してから足すまでの間に、数分つながらなくなる可能性があったので少しドキドキしてたんですが、実際にはつながらない時間は出ませんでした。付け替えたあとは、トップ・記事・記事一覧・About が200を返しました。どの応答にも OpenNext が付ける x-opennext ヘッダーが付いていたので、Worker から返っていると確かめられました。

Pages のプロジェクトは一旦消さずに残して、何か問題が出たらドメインを Pages に戻せるようにしていました。その後、2026年12月29日に消したので、今はこの方法では戻せません。

## 測ってみた

付け替える前に、PageSpeed Insights のモバイルで Worker 版と当時の本番（Pages）を測りました。Worker 版は [workers.dev](<http://workers.dev/>) のアドレスで動かしたものです。

| ページ | Worker 版 | Pages（当時の本番） |
| --- | --- | --- |
| トップのスコア | 83 | 71 |
| トップの LCP | 3.9秒 | 8.2秒 |
| 記事のスコア | 77 | 73 |
| 記事の LCP | 5.4秒 | 6.3秒 |

どれも1回ずつ測った値なので、数点の差は誤差の範囲だと思います。ただ、少なくとも前回みたいに遅くはなってないです。一安心。

ただ、Worker 版のトップでサーバーの応答に0.9秒かかっていたのは気になりました。[workers.dev](<http://workers.dev/>) では Workers Caching が効かないので、キャッシュなしで毎回描画した時間になります。本番のドメインではキャッシュから返るので、ここは付け替えたあとに測り直す予定です。付け替えた直後のトップの応答には、cf-cache-status: HIT が付いていました。

本番の TTFB は、前回の Pages の0.064秒と比べてみる予定です。あと、週に1回 GitHub Actions で Lighthouse を3回ずつ回して中央値を取る計測も入れているので、移行の前後の変化はこっちの数字でも見ていこうと思います。

## 前回の出戻り記の結論を見直す

せっかくなので、前回の出戻り記のまとめを今回の結果と並べてみます。

「SSG が使える = 速い、とは限らない」は、今回も当たっていたと思います。今回は SSG をやめて、Worker の手前のキャッシュから返す形にしました。

「個人ブログ・コンテンツサイトは Pages + Cache Rule」は、変わりました。next-on-pages が非推奨になって、Pages のままだと Next.js を上げられなくなったからです。速さを比べ直して変えたわけではないです。

「移行前に実際の TTFB を計測して判断することが大事」は、今回も同じようにやりました。[workers.dev](<http://workers.dev/>) の段階で PageSpeed Insights を測ってから、ドメインを付け替えています。

## 感想

一回やめた構成に戻るのは、正直ちょっと気まずかったです...笑 ただ、やめた理由を記事に残していたおかげで、前回と何が違うのかを比べやすかったです。書いておいてよかった。出戻り記に「原因を分けて考えるべきだった」と補足していたのも、今回の判断で割と役に立ちました。

今回の移行も Issue に計画を書くところから PR まで、AI と相談しながら進めました(マージの判断は自分でしてます)。計画と作業の分担は [Issue #668](<https://github.com/j19015/kt-tech.blog/issues/668>) に、変更の中身は [PR #669](<https://github.com/j19015/kt-tech.blog/pull/669>) に残っています。

次は、移行でやっと上げられるようになった Next.js 16 への更新をやろうと思います。

## おわりに

前回の出戻り記を読んで Workers をためらっていた方の参考になれば嬉しいです！間違っている点等ありましたら指摘いただけると嬉しいです。

## 参考文献

[https://opennext.js.org/cloudflare](<https://opennext.js.org/cloudflare>)

[https://github.com/cloudflare/next-on-pages](<https://github.com/cloudflare/next-on-pages>)

[https://developers.cloudflare.com/workers/platform/pricing/](<https://developers.cloudflare.com/workers/platform/pricing/>)

[https://developers.cloudflare.com/workers/platform/limits/](<https://developers.cloudflare.com/workers/platform/limits/>)
