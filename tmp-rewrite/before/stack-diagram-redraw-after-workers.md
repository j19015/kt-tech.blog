# Pages から Workers に移したので、README の構成図を描き直した

- URL: https://kt-tech.blog/blogs/stack-diagram-redraw-after-workers
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-12
- 最終更新: 2026-12-12
- カテゴリ: 実装
- タグ: Claude Code, GitHub

## この記事でわかること

- 移行前と移行後の構成図の比較
- stack-diagram の HTML で直したところ
- 図だけでは伝わらないキャッシュの変化
- 描き直しで見落としていた2つのこと

## 前提

stack-diagram などで、HTML から構成図を書き出している方向け

## 概要

11月に、AI に構成図を描いてもらう skill「stack-diagram」で、このブログの README に構成図を載せました。そのときの話は「[構成図をAIに描いてもらうskill「stack-diagram」でブログのREADMEに構成図を載せてみた](<https://kt-tech.blog/blogs/stack-diagram-architecture-readme>)」に書いています。

そのあと、12月3日にブログの配信を Cloudflare Pages から Cloudflare Workers（OpenNext）に移しました。移した理由は「[一度やめた Cloudflare Workers に、もう一度ブログを移した](<https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again>)」にまとめています。

配信先が変わったので、README の構成図も描き直しました。この記事では、移行前と移行後の図を並べて、どこをどう直したかを書いていこうと思います。描き直したつもりで見落としていたところも2つあったので、あわせて残しておきます。作業は前回と同じく Claude Code にお願いしています。

## 対象者

対象者は下記のような方々になります。

- stack-diagram などで、HTML から構成図を書き出している方
- 構成を変えたあと、README の構成図をどう直すか迷っている方

## 移行前と移行後の図

まずは並べてみます。上が移行前（Pages）、下が移行後（Workers）です。

![移行前の構成図。点線の枠は Pages で、Next.js 15 が edge runtime で動いている](https://img.kt-tech.blog/images/posts/stack-diagram-redraw-after-workers/architecture-pages.webp)

![移行後の構成図。点線の枠は Workers で、Next.js 16 が OpenNext で動いている](https://img.kt-tech.blog/images/posts/stack-diagram-redraw-after-workers/architecture-workers.webp)

並べてみると、変わったのはオレンジの点線の枠の中だけでした。読者のリクエストがキャッシュに届き、キャッシュが無いときだけ Next.js が Notion の API を叩く流れは同じです。D1、Turnstile、R2 とのつながりも変わっていません。

## 図で直したところ

直したのは下記の5か所です。

| 場所 | 移行前 | 移行後 |
| --- | --- | --- |
| 点線の枠の名前 | Pages（Pages のロゴ） | Workers（Workers のロゴ） |
| CDN Cache の説明 | 7-day cache rule | workers caching |
| Next.js の名前 | Next.js 15 | Next.js 16 |
| Next.js の説明 | edge runtime | OpenNext |
| 図の上の日付と説明文 | 2026-11、Pages の説明 | 2026-12、Workers の説明 |

stack-diagram は HTML 1枚が元データなので、直す作業は文字の書き換えだけでした。ノードの位置と矢印は1つも動かしていません。HTML の差分は下記のとおりです（ロゴの data URI は省略しています）。

```javascript
-<div class="g-label"><img src="data:image/svg+xml;base64,..." alt="">Pages</div>
+<div class="g-label"><img src="data:image/svg+xml;base64,..." alt="">Workers</div>

-<div class="name"><span>CDN Cache</span></div><div class="role"><span>7-day cache rule</span></div>
+<div class="name"><span>CDN Cache</span></div><div class="role"><span>workers caching</span></div>

-<div class="name"><span>Next.js 15</span></div><div class="role"><span>edge runtime</span></div>
+<div class="name"><span>Next.js 16</span></div><div class="role"><span>OpenNext</span></div>
```

HTML を直したあとは、前回と同じ手順で PNG を撮り直しました。Playwright でローカルの HTML を開き、解像度を2倍にしてライト版とダーク版を撮ります。

移行前の PNG は、Git の履歴から取り出しました。上の比較の画像もこれで用意しています。

```bash
# 構成図を Workers 版に直す前のコミットから取り出す
git show 830eb50:docs/architecture.png > architecture-pages.png
```

構成図をコードと同じリポジトリに置いておくと、後からこういう比較が簡単にできるのはいいなと思いました。

## 図だけでは伝わらないところ

一方で、図の上では1行しか変わっていないのに、中身は大きく変わったところもあります。キャッシュです。

|  | 移行前（Pages） | 移行後（Workers） |
| --- | --- | --- |
| 仕組み | ゾーンの Cache Rule | Workers Caching |
| 対象 | /blogs/、/categories/、/tags/、/archives/ の下 | s-maxage を返すページすべて |
| 保持する期間 | 7日 | トップと記事一覧は1時間、記事などは1日 |
| 期間を決める場所 | Cache Rule | next.config.js の s-maxage |

Pages で効いていたゾーンの Cache Rule は、Worker の応答には効きません。なので移行後は、Next.js が返す Cache-Control の s-maxage で期間を決めています。期限が切れたあとは、最初の読者が Worker の描画を待つことになります。

図ではこれが「7-day cache rule」から「workers caching」への1行の書き換えになります。期間や期限切れのときの動きまでは、ノードの下の小さな文字には収まりません。なので、細かいところは README の「仕組み」の表に書いて、図は流れだけを見せる役にしています。

もう1つ、図に描いていない流れもあります。デプロイの前に、GitHub Actions が記事の読了時間などを Notion に書き戻しています。これは移行の前からある処理ですが、今の図には矢印がありません。今回は図の外に置いたままにしました。

## 描き直しで見落としていたところ

### Next.js の版が古いままだった

1つ目は Next.js の版です。

12月3日に構成図の PNG を撮り直したのは、13時58分でした。その3分後の14時01分に、Next.js 16 に上げる PR をマージしています。図は「Next.js 15」のまま、この記事を書く12月11日まで README に載っていました。

図を見直して、やっと気づきました。README の本文と、AI 向けの説明ファイル（`claude.md`）にも古い版が残っていました。`claude.md` は Tailwind CSS も 3.3.3 のままでした。Tailwind CSS は同じ日に 4 へ上げています。

依存を上げる PR では、package.json しか見ていなかったのが原因だと思います。次からは、版を上げたら README と図の中も「Next.js 15」のような文字で検索するようにします。

### Workers のロゴが入っていなかった

2つ目はロゴです。

移行前は、点線の枠の名前の横に Pages のロゴがありました。移行のときは枠の名前を「Workers」に書き換えましたが、Pages のロゴを外しただけで、Workers のロゴを入れていませんでした。

stack-diagram の手順では、ロゴは svgl などから公式のものを取ってきます。ただ、移行のときは HTML の文字だけを書き換えたので、ロゴを取りに行く手順が抜けていました。文字だけを直す修正だと、ロゴの差し替えは忘れやすいなと思いました。

今回、svgl から Workers のロゴを取ってきて入れています。

## 感想

よかったところと気をつけたいところは下記です。

- 元データが HTML なので、描き直しは文字の書き換えで済んだ。位置や矢印を一から考えなくていいのはかなり楽でした
- 前の図が Git に残っているので、移行前後を並べるのが簡単だった
- 図の中の文字は、コードの変更と一緒には更新されない。版の数字やロゴは、思ったより古いまま残ります

## おわりに

ここまで読んでいただきありがとうございます。構成を変えたときは、README の図の中身も一度見直してみてください。自分のように、版の数字が古いまま残っているかもしれません。

間違っている点等ありましたら指摘いただけると嬉しいです。

## 参考文献

[https://github.com/caru-ini/stack-diagram](<https://github.com/caru-ini/stack-diagram>)

[https://github.com/j19015/kt-tech.blog/issues/723](<https://github.com/j19015/kt-tech.blog/issues/723>)
