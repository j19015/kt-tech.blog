# 【設計】Cursor Origin は GitHub を置き換えない — 「正」を残したまま、レビューの場所だけ移す設計

- URL: https://kt-tech.blog/blogs/cursor-origin-mirror-design
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-08-19
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Cursor, GitHub

## この記事でわかること

- Origin は単体でコードをホストできる git forge で、その上で既存リポジトリの入口として GitHub ミラーが用意されていること
- ミラー経路では GitHub が「正」のままだという割り切りと、それが導入の判断を不要にしていること
- GitHub から同期して実測した「入ってくるもの／入ってこないもの」（PR は342本まるごと入るが、Actions のチェックとブランチ保護は入らない）
- 目玉の Code Tour が何をしてくれて、どこで無力になるのか（PR 本文が薄いと何も出ない）
- 「有料プランはデフォルトON」の正確な意味と、いま気をつけておくこと

## 前提

GitHub で普段プルリクエストを回していれば読めます。手元で試す場合は Cursor の有料プラン（Pro / Teams / Enterprise）が要ります。

2026年8月17日に、Cursor が <strong>Origin</strong> というコードホスティングを公開しました。ざっくり言うと GitHub の対抗馬です。

ただ、実際に触ってみたら「対抗馬」から想像するものとは結構違いました。Origin 単体でコードをホストすることもできるんですが、<strong>既存のリポジトリを迎え入れるときは、GitHub を倒しにいかない。「正」を GitHub に残したまま、人が見る場所だけ持っていく</strong>という作りになってました。ここがかなり巧いなと思ったので、自分のブログのリポジトリを実際に同期して確かめた話を書いていこうと思います。

> **メモ**
>
> <strong>この記事の要点</strong>
>
> - Origin は<strong>単体でコードをホストできる</strong> git forge。そのうえで、既存リポジトリの入口として<strong>GitHub ミラー</strong>が用意されている
> - そのミラー経路では <strong>GitHub が source of truth のまま</strong>で、閲覧とレビューだけ Cursor 側に来る。この割り切りが巧い
> - 同期すると PR は342本まるごと入ってくるが、<strong>Actions のチェックとブランチ保護は入ってこない</strong>
> - 目玉の <strong>Code Tour</strong>（AIがレビュー観点を書く）は、<strong>PR 本文が薄いと何も出ない</strong>。書いた分だけ効く機能だった
> - ローンチの3時間半後に GitHub が6時間42分落ちた。出来すぎているが、狙ったものではないらしい
> - 有料プランは<strong>デフォルトON</strong>。ただし「勝手にコードがミラーされる」という意味ではない

## ローンチの3時間半後に GitHub が落ちた

まずは外堀からです。Origin が有料ユーザーに配られ始めたのが月曜の朝で、その約3時間半後に GitHub のステータスページが真っ赤になりました。VentureBeat の記事によると、<strong>6時間42分</strong>の全体障害。プルリクエスト・Issue・API のエラー率が20%前後、アーカイブと raw ファイルのダウンロードで50%近く。SAML / OIDC / SCIM みたいなエンタープライズの SSO も落ちて、Copilot も巻き添えになってます。

GitHub の競合がローンチした日に GitHub が落ちる、というのはさすがに出来すぎなんですが、製品のローンチ日は何週間も前に決まるものなので狙ったものではなさそうです(多分)。Cursor の中の人が「もっと早く出すつもりだったけど GitHub が落ちてたので」と自分の会社のローンチを引用ポストしていて、そこが一番面白かったです笑

Cursor 公式のポストは割と淡々としていて、「Origin が本日公開されました。高速で、使いやすく、Cursor と深く統合されています。GitHub からリポジトリを同期すればすぐ始められます」という内容でした。で、この最後の一文が、実はこの製品の設計そのものなんですよね。

## とりあえず同期してみる

`cursor.com/codebase` を開くと Codebase というタブが増えてて、「Early Beta」のバッジが付いてます。Pro プラン以上で使えて、無料プランだと出てこないです。

ここで<strong>入口が2つあります</strong>。`+ New` で Origin 上に空のリポジトリを新しく作るか、`Sync from GitHub` で既存のリポジトリをミラーするかです。

前者を選んだ場合、<strong>GitHub は一切登場しません</strong>。`https://origin.cursor.com/{owner}/{repo}.git` を remote にして普通に push すれば、それで Origin が正です。CLI なら `origin repo create` でも作れます。なので Origin は、<strong>それ単体で git forge としてちゃんと成立してます</strong>。

今回は既存のブログのリポジトリで試したかったので後者を選びました。<strong>なのでここから先は、特に断りがなければ「ミラー経路」の話です。</strong>あと、個人的に一番おもしろかったのもこのミラー経路の設計でした。

やることは「Sync from GitHub」を押して、GitHub の組織とリポジトリを選ぶだけです。数分待つと、下記のようになります。

![Origin のコード閲覧画面。ファイルツリー、最新コミット、ブランチ数が GitHub とほぼ同じ配置で並ぶ](https://img.kt-tech.blog/images/posts/cursor-origin/repo-tree.webp)

もう完全に見慣れた画面です。ファイルごとの最終コミットメッセージ、83ブランチ、`Go to file`、History。GitHub を使ったことがあれば説明いらないと思います。ここは差別化するところじゃない、という判断なんだろうなと。

コード検索も普通に速いです。

![リポジトリ内のコード検索結果。ファイルパスと該当行がシンタックスハイライト付きで並ぶ](https://img.kt-tech.blog/images/posts/cursor-origin/code-search.webp)

## 何が入ってきて、何が入ってこないか

ここが実際に触らないとわからないところでした。ドキュメントに書いてあることと、見て確かめたことを並べておきます。

| 対象 | 同期 | 実際に見た挙動 |
| --- | --- | --- |
| コミット履歴・ブランチ・タグ | 入る | 83ブランチがそのまま並ぶ |
| プルリクエスト | 入る（双方向） | クローズ済み342本。本文・コメント・bot のコメントまで丸ごと |
| Issues | 入らない | そもそもタブが存在しない |
| GitHub Actions のワークフローとシークレット | 入らない | PR の Checks 欄は「No checks」のまま |
| ブランチ保護 | 入らない | 「No rulesets protect this repository yet」。Origin 側で作り直す |

PR がここまで丸ごと来るのは正直びっくりしました。2年前の PR を開いたら、当時の Vercel bot と Cloudflare Pages bot のコメントまでテーブルごと再現されてて、しかも右側に「Previews」として当時のプレビュー URL が抜き出されてました。ただ表示してるだけじゃなくて、ちゃんと解釈してるんですよね。懐かしい。

![PR の差分ビュー。左にファイルツリー、右に分割表示の差分、上部に Code Tour と Files Viewed](https://img.kt-tech.blog/images/posts/cursor-origin/pr-changes.webp)

一方で <strong>Checks とブランチ保護が来ない</strong>のは、移行を考えるなら地味に効いてきます。CI の結果が見えない PR 画面は、レビューの最終判断の場所にはできないので。ここを埋めるのが後で書くアプリ連携、という組み立てになってます。

## 設計の核心は、この1画面に出ている

リポジトリの Settings を開くと、下記のような図が出てきます。

![Sync Status の画面。左に Origin（Mirror）、右に GitHub（Source）、間に Synced の表示](https://img.kt-tech.blog/images/posts/cursor-origin/sync-status.webp)

左が Origin で <strong>Mirror</strong>、右が GitHub で <strong>Source</strong>、真ん中に Synced です。

これがミラー経路の設計そのものなんですよね。<strong>既存のリポジトリを持ってくるときに、GitHub を捨てさせない。</strong> push 先は GitHub のままでいいし、権限も GitHub の read / write をそのまま写す。Origin 側でやるのは、見ることとレビューすることだけです。PR のコメントだけは双方向に流れます。

なんでこれが巧いかというと、<strong>移行の意思決定がいらないから</strong>です。ソース管理の乗り換えって、エンジニア組織がやる中でもかなりリスクの高いプロジェクトなんですよね。CI も、監査ログも、ブランチ保護も、ツールチェーンの全連携も、全員の手癖も一緒に動かすことになる。early beta の製品にそれを承認する決裁者はまずいないと思います。

でも「読むための2枚目の窓」なら、承認する必要すらないんですよね。試してもタダだし、やめても何も壊れない。で、そのあいだに<strong>エンジニアが1日の大半を過ごす画面だけが静かに移っていく</strong>、という感じです。

そして Settings の Advanced には下記があります。

![Danger Zone。Detach from GitHub と Delete repository の2つ](https://img.kt-tech.blog/images/posts/cursor-origin/danger-zone.webp)

「Detach from GitHub — このリポジトリを GitHub から切り離し、<strong>Cursor を source of truth にする</strong>」。ボタン1個です..!

ミラーとして入り込んで、レビュー体験で気に入ってもらえたら、最後にこのボタンを押してもらう。導線としてはめちゃくちゃきれいだなと思いました。ちなみに隣の Delete repository のほうは「GitHub 側のリポジトリには影響しません」と書いてあって、そこは親切です。

## 目玉の Code Tour と、その正体

さて本題です。PR の差分ビューに <strong>Code Tour</strong> というタブがあります。押すと、AI がその PR の要約を書いてくれます。

![Code Tour の Overview。変更内容と「確認してほしい点」が日本語で書かれている](https://img.kt-tech.blog/images/posts/cursor-origin/code-tour.webp)

自分の PR で試したら、下記のように出ました。

> **ポイント**
>
> 記事ページの `<title>` だけ、Next.js の metadata template によるサイト名サフィックスを外しています。（中略）確認してほしい点は、ルート側の `title.template` が本当に `%s | kt-tech.blog` 相当であることと、記事以外のページがこれまで通りサフィックス付きになることです。

「確認してほしい点」まで書いてくるのか、と最初は普通に感心しました。しかもちゃんと日本語です。

ただ、ここでちょっと引っかかったんですよね。この PR、本文を書いたのは Claude なんです。<strong>AI が書いた説明を AI が要約してるだけなんじゃないか？</strong> と。

なので、AI が本文を書いてない古い PR で試してみました。

| PR | 本文 | Code Tour の出力 |
| --- | --- | --- |
| #536 | Claude が書いた長文（数値・表つき） | 日本語で要約し、「確認してほしい点」まで書く |
| #196 | 「#195 の対応」の2行だけ（差分は+12行ある） | <strong>No matching steps</strong>。何も出ない |
| #156 | 「PF関連の追加修正」 | <strong>Empty diff</strong> と言いながら、その下に2ファイルの差分を表示。ブランチ名から「likely a portfolio feature」と英語で推測 |

![Code Tour が Empty diff と表示しているが、その下には2ファイルの差分が並んでいる](https://img.kt-tech.blog/images/posts/cursor-origin/code-tour-empty.webp)

差分がちゃんとあるのに「diff が空なのでツアーは作れません」と言って、その真下に差分を出してる。early beta らしいバグです(かわいい)。

で、これをどう受け取るかなんですが、自分は<strong>むしろ納得した</strong>というか。

要は Code Tour は「<strong>PR 本文を書かなくても AI が説明してくれる</strong>」機能じゃなくて、「<strong>本文が書けてるときに、レビュアー向けに整形し直してくれる</strong>」機能なんですよね。材料がなければ何も出ない。当たり前といえば当たり前なんですが、AI 機能の紹介記事だと「差分から自動で」と書かれがちなところなので、ここは自分で試してよかったなと思いました。

裏返すと、<strong>PR 本文をちゃんと書く（or エージェントに書かせる）運用とセットで初めて効く</strong>ということです。そこが噛み合ってるチームには相当効きそうです。

ちなみにこのあたりの機能は、Cursor が2025年12月に買収した <strong>Graphite</strong> の技術が入ってるみたいです。スタックした PR を積んでレビューする、あの Graphite です。Origin を Compile 2026 のステージで発表したのも Graphite の共同創業者の Tomas Reimers で、開発も彼が率いてます。差分ビューの「Files Viewed」のカウンタとか、いかにも Graphite っぽいなという感じがしました。

## CI とデプロイはアプリで埋める

Actions が来ない代わりに、アプリ連携があります。初日に揃ってるのは3つです。

![アプリ一覧。Buildkite、Depot、Vercel の3つが並ぶ](https://img.kt-tech.blog/images/posts/cursor-origin/apps.webp)

個人的に注目したいのが Depot の説明文で、「<strong>Runs your Actions workflows without GitHub</strong>」と書いてあります。既存の GitHub Actions のワークフローを、書き換えずにそのまま走らせる、と。Buildkite も同じくワークフロー互換で、独自のパイプラインを上に乗せられます。Vercel は PR ごとのプレビューとマージ時の本番デプロイです。

なので Cursor は「ビルドを書き直せ」とは一言も言ってないんですよね。ここも「承認が要らない」設計の一部なんだと思います。

あと Automations という機能があって、push や PR のイベントでクラウドエージェントを起動できます。エージェントが Origin のリポジトリをクローンして、ブランチを切って、コミットして、PR を出すところまでやってくれます。<strong>コードとPRとエージェントが同じ画面にいる</strong>というのが、Cursor 側の一番の売り文句です。

## なぜ Cursor がコードホスティングを作るのか

背景の数字が割と説得力あるなと思ったので、いくつか引いておきます（どれも VentureBeat の記事経由です）。

- Cursor 内でマージされた PR の <strong>35%</strong> は、クラウド VM で自律的に動くエージェントが開いたもの
- GitHub の Octoverse 2025 では、月あたりのマージ済み PR が <strong>4,320万件</strong>で前年比 +23%
- 一方 DORA の2025年レポートでは、AI の利用はデリバリのスループットとは正の相関、<strong>安定性とは負の相関</strong>

コードを書くことはもうボトルネックじゃなくて、<strong>レビューして統合するところが詰まってる</strong>。で、PR の3分の1が人間じゃなくソフトウェアから来るようになると、レビューキューは「会話」じゃなくて「スケジューリング問題」になる。人間のために作られた forge はその前提で設計されてない、というのが Cursor の主張です。

この主張自体は、割と筋が通ってると思うんですよね。

GitHub 側の事情もあります。LeadDev の集計だと2025年5月から2026年4月までにインシデントが257件、うち major が48件。ざっくり週1です(多い...)。Zig は2025年11月に Codeberg へ移って、Ghostty も今年4月に離脱を表明してます。

## 気をつけておくこと

ここは短めにですが、一応書いておきます。

<strong>「デフォルトON」の正確な意味。</strong> changelog には「有料プランの全ユーザーに本日から。ただしエンタープライズは管理者がオプトアウトできる」と書かれています。オプトインじゃなくてオプトアウトです。ただ誤解しやすいんですが、これは<strong>Origin という機能が使える状態になる</strong>という意味で、リポジトリが勝手にミラーされるわけではないです。自分のケースでも、`Sync from GitHub` を自分で押すまで一覧は空でした。とはいえ、<strong>組織として「自社のコードを新しいホストに置いていいか」を判断していない状態で、押せば置ける状態になっている</strong>のは事実なので、そこは分けて考えたほうがよさそうです。

<strong>データまわりの規約がまだ無い。</strong> 保持期間、保管場所、学習への利用、サブプロセッサ、移行ツール。このあたりが今のところ公開されてません。製品ページは契約じゃないので、<strong>正本を置く場所としてじゃなく、GitHub の上に乗る便利レイヤーとして扱う</strong>のが今のところいいかなと思ってます。幸い、アーキテクチャがもうそうなってるので、そう使う分には何も無理してないです。

<strong>持ち主が変わったばかり。</strong> SpaceX による Anysphere（Cursor の運営元）の買収が8月14日に完了して、Cursor は SpaceXAI という部門の下に入りました。Origin のローンチはその3日後です。エディタとホスティングとモデルを同じ会社が持つ形になったので、コードの扱いをどう決めるのかは、これから見えてくる話かなと思います。ちなみに `cursor.com` の入力欄でモデル名を見たら `Cursor Grok 4.6 High Fast` になってて、ああそうか...という感じでした。

## で、乗り換えるべきか

乗り換えるかどうか、という問いの立て方がそもそも Origin の設計に合ってないんだと思います。<strong>乗り換えなくていい</strong>というのがこの製品の一番の主張なので。

自分の結論としては、下記のような感じです。

- <strong>試すのはコストがほぼゼロ。</strong> ミラーなので壊れないし、やめても GitHub 側は無傷
- <strong>効くのは、PR 本文がちゃんと書かれているチーム。</strong> Code Tour もエージェント連携も、そこに乗っかる機能
- <strong>正本を移すのはまだ早い。</strong> ブランチ保護も CI も作り直しになるし、何よりデータの規約が出ていない
- 個人のリポジトリなら、<strong>レビュー画面を1枚増やす</strong>くらいの気持ちで置いておくのがちょうどいい

個人的に一番おもしろかったのは、機能そのものより「<strong>GitHub を正に残す</strong>」と最初に決めたところでした。倒しに行かないことで、導入の判断をいらなくしてる。強い製品の作り方だなと思います。

そのうえで、Danger Zone にちゃんと「Detach」ボタンが置いてあるわけで...。そこまで含めて設計だな、というのが正直な感想です。

## 参考リンク

- [Origin | Cursor Docs](<https://cursor.com/docs/origin>)
- [Origin Code Hosting（Cursor Changelog・2026年8月17日）](<https://cursor.com/changelog/origin-code-hosting>)
- [Cursor · Origin（製品ページ）](<https://cursor.com/origin>)
- [Cursor launches Origin code hosting platform as GitHub outage exposes opening in AI coding race（VentureBeat）](<https://venturebeat.com/infrastructure/cursor-launches-origin-code-hosting-platform-as-github-outage-exposes-opening-in-ai-coding-race>)
- [Mirror a GitHub repository | Cursor Docs](<https://cursor.com/docs/origin/mirror-github>)
- [Origin integrations | Cursor Docs](<https://cursor.com/docs/origin/integrations>)
