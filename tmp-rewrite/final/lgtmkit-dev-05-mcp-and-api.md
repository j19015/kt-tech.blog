# 【LGTMKit 開発記 #5】AI のレビューにも LGTM 画像を。MCP サーバーと API

- URL: https://kt-tech.blog/blogs/lgtmkit-dev-05-mcp-and-api
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-14
- 最終更新: 2026-12-15
- カテゴリ: 実装
- タグ: MCP, Claude Code, Cloudflare

## この記事でわかること

- AI エージェントが PR を承認するときに LGTM 画像を添える MCP サーバー
- 仕様の 2026-07-28 版と古い版の両方に、状態を持たずに答える方法
- Durable Objects を使わず、無料枠に収める作り
- 事例を調べてから、API と MCP の説明ページを作った話

## 前提

MCP（Model Context Protocol）を名前だけでも聞いたことがあると読みやすいです。

## 概要

最近は AI にコードをレビューさせて、そのまま承認までさせることがあります。便利なんですが、承認のコメントが「LGTM」の文字だけだと、正直ちょっと味気ないんですよね。

なので、プロジェクトのチャットにこう書いてみました。

> AI にレビューさせて承認させるのはいいんだけど味気ない。MCP 経由とかで使わせるのは難しい？

今回は、この一言から作ることになった MCP サーバーと、開発者向けの説明ページについて書いていこうと思います。

## 対象者

対象者は下記のような方々になります。

- MCP サーバーを自分で作ってみたい方
- Cloudflare Workers の無料枠で MCP サーバーを動かしたい方
- Claude Code に PR のレビューや承認を任せている方

## できたもの

`https://lgtmkit.com/mcp` に MCP サーバーを置いています。Claude Code なら、下記の 1 行を打つだけで使えるようになります。ログインもキーもいりません。

```bash
claude mcp add --transport http --scope user lgtm https://lgtmkit.com/mcp
```

ツールは下記の 2 つです。

| ツール | 内容 |
| --- | --- |
| `get_lgtm_image` | おまかせで 1 枚返す。`cat` などのキーワードや、`SHIP IT` などの文字で絞り込める |
| `search_lgtm_images` | 写真の題名で探して、最大 10 枚返す。AI が文脈に合う 1 枚を選ぶ |

ついでに、レビューから承認までを決まった手順で頼めるプロンプト `approve_with_lgtm` も用意しました。Claude Code では `/mcp__lgtm__approve_with_lgtm` として呼べます。

実際に、手元の Claude Code に自分の PR をレビューさせてみたときのコメントがこれです。Claude Code が `get_lgtm_image` で猫の LGTM 画像を取ってきて、Markdown を変えずに最後に貼ってくれました。手元の gh で投稿したので、投稿者は自分のアカウントになっています。

![Claude Code が MCP で取った LGTM 画像を添えて書いた承認コメント](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-810a-8312-fb48d348e9fa?s=1020c949dca42e3da5b2fc082eff2af3)

写真: 「Felis catus 02」Crusier（CC BY 3.0）。LGTMKit で切り抜き、文字を加えています。[作品の詳細](<https://lgtmkit.com/p/vKnWFytS4v>)

### Markdown を AI に書き換えさせない

返す Markdown には、画像の詳細ページへのリンクが入っています。CC BY の写真だと、このリンクがクレジットの表示になります。

AI が気を利かせて Markdown を整えようとしてリンクを消してしまうと、ライセンスの条件を満たせなくなります。そこで、サーバーの `instructions` に「承認するときは get_lgtm_image を呼び、Markdown をそのまま最後に貼る。Markdown は変えない」と書いておきました。

## 無料枠に収める

MCP サーバーの話が出たとき、自分は次に「お金は追加でかからない？」と聞きました。

Cloudflare の MCP の例は、Durable Objects（`McpAgent`）を使うものが多いです。でも、このサーバーは画像を 1 枚返すだけなので、会話の状態を持つ必要がありません。そこで、既存の Worker に `/mcp` のルートを足して、1 回の POST に 1 回の JSON で答えるだけにしました。Durable Objects も KV も、SSE の常時接続も使っていません。

公式の TypeScript SDK も使いませんでした。Node 向けの部品が多くて、Worker に入れると重くなるためです。ツール 2 つとプロンプト 1 つくらいなら、JSON-RPC を直接書いてもプロトコルの部分は 400 行足らずで済みました。

## MCP の仕様の 2026-07-28 版で変わったところ

作り始める前に MCP の仕様を確かめたら、2026-07-28 版でかなり大きく変わっていました。

- `initialize` の手順が無くなり、リクエストごとに `_meta` で版を伝える
- セッション（`Mcp-Session-Id`）と、GET で開く SSE の常時接続が無くなった
- POST には `MCP-Protocol-Version`・`Mcp-Method`・`Mcp-Name` のヘッダーが要る
- サーバーは `server/discover` を持つ

ところが、手元の Claude Code や公式 SDK は、まだ `initialize` から始める古い版で接続してきます。

そこで、`_meta` に版があれば新しい版として、無ければ古い版として答える「両対応」にしました。新しい版はもともと状態を持たない作りなので、古い版で答えるときもセッション ID を出さずに済んでいます。

対応していない版が来たときは、使える版の一覧を返すようにしています。

```json
{"jsonrpc":"2.0","id":9,"error":{"code":-32022,"message":"Unsupported protocol version",
 "data":{"supported":["2026-07-28","2025-11-25","2025-06-18","2025-03-26"],"requested":"1900-01-01"}}}
```

## 別の Claude にレビューさせる

実装が終わったところで、自分は「subagents とかでレビューさせなよ」と頼みました。そうして PR を別の Claude（subagent）にレビューさせたら、割と大きな問題が見つかりました。

ツールを呼ぶたびに、`ORDER BY RANDOM()` と `LIKE '%…%'` で公開中の画像を全部読んでいました。D1 の無料枠は「読んだ行数」で数えるので、AI がツールをくり返し呼ぶと無料枠を使い切って、サイト全体が止まるおそれがありました。

そこで、公開中の画像の一覧を Worker のメモリに 5 分だけ持って、選ぶのと絞り込むのは JavaScript でやる形に変えました。これで D1 を読むのは、Worker のインスタンスごとに 5 分に 1 回だけになっています。

ほかにも、本文の大きさの上限、見本の写真のクレジットへのリンク、新旧の版の判定の抜けなどが見つかりました。この日から「PR を出す前に subagent にレビューさせる」を、全部の作業のルールにしています。

## 説明のページは事例を調べてから作る

MCP を作ったスレッドとは別に、公開 API の説明ページ `/docs/api` も作っていました。Chrome 拡張が使っている API を、ほかの人も使えるようにするためです。

ここで Claude には「API とか MCP とか公開するなら、同じようにしてるプロダクトを参考にしつつ」「自分だけで決めないこと」と伝えました。2 つのスレッドがそれぞれ事例を調べて、持ち寄ってくれたのが下記です。

| 事例 | 参考にしたところ |
| --- | --- |
| [Unsplash](<https://unsplash.com/documentation>) | はじめにクレジットの決まり、次にエンドポイントごとの見出し・パラメーター・応答の例 |
| [GIPHY](<https://developers.giphy.com/docs/api/quick-start-guide/>) | 左のナビ、最初に試す手順、AI 向けの `llms.txt` |
| [Svelte](<https://svelte.dev/docs/mcp/remote-setup>) | ドキュメントの中に MCP を置き、クライアントごとに設定を書く |
| [Linear](<https://linear.app/docs/mcp>) | URL、クライアント別の設定、使い方の例、FAQ の順 |

どの事例も、開発者向けドキュメントの中に API と MCP を並べていました。Claude がそれを構成の 3 案にまとめてくれて、自分は「`/docs` にまとめる」案を選んでいます。AI のエージェント向けには、GIPHY にならって `/llms.txt` も置きました。

![/docs/mcp のページ](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-81d2-92dd-df67b5261685?s=713787a973027ef11cff29bcf1ea2fef)

![/docs/api のページ](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-81f9-932f-e5a65622f62d?s=2145cca3bff74d670573397cb0601981)

### 入口を見つけやすくする

公開したあとで、ふと「MCP の使い方はサイトのどこから見られるんだろ」と聞いてみました。確かめてもらうと、フッターの「開発者向け」から一覧に行くしか道がなかったんですよね。

なのでヘッダーに「API・MCP」を足しました。「開発者向け」や「Docs」より、探している人が思い浮かべる言葉をそのまま出した方が分かりやすいと思います。

## おまけ: 「cat」で探したらキツネが出た

同じ日に、ギャラリーに言葉の検索も足しました。

最初は部分一致で比べていたんですが、「ねこ」で探すと英語の `cat` が作者名の「Bouketen<strong>Cate</strong>」に当たって、キツネの画像が出てきました...笑

今は、英数字は語の頭から比べるようにしています。作品名などをつないだ文字列の前に空白を足して、`LIKE '% cat%'` で当てる形です。Commons の作品名はほとんど英語なので、猫・犬・海などのよく探されそうな日本語は、英語に広げて探しています。

## まとめ

MCP サーバーは、状態を持たなければ既存の Worker の 1 ルートで作れます。仕様の 2026-07-28 版と古い版の両方に、SDK なしで答えられました。Claude が書いたコードは別の Claude にレビューさせていて、今回は無料枠を使い切る経路が見つかっています。

## おわりに

ここまで読んでいただきありがとうございます。

次回は、無料枠で回すための工夫について書いていこうと思います。キャッシュ、D1 の読み取り行数、API の回数の制限、セキュリティの点検あたりの話です。

---

スクリーンショットに写っている写真は、Wikimedia Commons の作品（CC0・パブリックドメイン・CC BY）です。作品名・作者・ライセンスは、LGTMKit の各画像の詳細ページに載せています。
