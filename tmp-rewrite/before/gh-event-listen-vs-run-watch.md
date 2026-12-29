# 【GitHub CLI】CI 待ちを gh run watch から gh event listen に変えられるか試してみた

- URL: https://kt-tech.blog/blogs/gh-event-listen-vs-run-watch
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-28
- 最終更新: 2026-12-28
- カテゴリ: 学習メモ
- タグ: GitHub, Claude Code, 自動化

## この記事でわかること

- gh event listen で PR の CI 完了を待つ方法と、実際に届いた JSON
- gh run watch が4分弱で API を約210回叩いていたこと
- 待ち始める前のイベントは届かない、などの注意点
- マージ後のデプロイ待ちには、まだ gh run watch が要ること

## 前提

gh CLI で PR や GitHub Actions を触ったことがある方向けです。gh event listen は v2.105.0 以降で使えます。プレビュー機能なので、アカウントによっては waitlist への登録が必要です。

## 概要

この記事では、GitHub CLI に増えた `gh event listen` を使って、PR の CI が終わるのを待ってみた話について書きます。

最初、自分は「`gh run watch` っていう新機能が出たらしい」と思っていました。で、調べてみたら `gh run watch` は2021年4月の v1.9.0 からある機能でした（5年以上前...）。

新しかったのは `gh event listen` の方です。2026年11月の v2.105.0 で入ったもので、`gh run watch` のヘルプにも「ポーリングせずに待ちたいならこっち」と案内が載るようになっていました。

自分は Claude Code に CI の完了待ちをよくやってもらっているので、これは割と関係ある話だなと思って試してみました。

## 対象者

- CI が終わるのを `gh run watch` で待っている方
- Claude Code などのエージェントに、PR の CI やレビューを待たせている方

## 動作環境

| 項目 | バージョン |
| --- | --- |
| OS | macOS 27.2 |
| gh | 2.108.0 |

`gh event listen` はまだプレビューです。公式ドキュメントでは waitlist に登録して、承認されたアカウントから使えると書かれています。自分のアカウントでは普通に動きました。

有効かどうかは、下記を叩いてみるのが早いと思います。使えないアカウントだと 403 が返ってくるみたいです。

```bash
gh event subscription list
```

## gh run watch と何が違うの？

`gh run watch` は、デフォルトで3秒おきに「終わった？」と GitHub に聞きにいきます。いわゆるポーリングです。

`gh event listen` は接続を開いたまま待っていて、何か起きたら GitHub の方から教えてくれます。裏側は GitHub Event Streams という仕組みで、Server-Sent Events で届きます。Webhook と違って受け口の URL を公開しなくていいので、手元の PC でそのまま待てます。これは結構嬉しい。

## 試してみた

このブログのリポジトリで開いていた PR の CI を再実行して、終わるのを待ってみました。

```bash
gh event listen \
  --resource https://github.com/OWNER/REPO/pull/123 \
  --event com.github.pull_request.check_suite.status.changed.v1 \
  --timeout 9m
```

叩くと、まず下記が出ます。

```text
Listening for events.
Changes made before this point are not reported; read the current state now.
```

そのまま待っていると、CI が終わったところで JSON が1行出て、コマンドも終了しました。見やすいように改行して、ID は仮のものに変えています。

```json
{
  "specversion": "1.0",
  "id": "00000000-0000-0000-0000-000000000000",
  "source": "https://api.github.com/repositories/123456",
  "type": "com.github.pull_request.check_suite.status.changed.v1",
  "subject": "pulls/123",
  "datacontenttype": "application/json",
  "dataschema": "https://api.github.com/schemas/events/pull-request-check-suite-status-changed/1.0.0/schema.json",
  "time": "2026-12-28T03:08:59.955761194Z",
  "data": {
    "api_url": "https://api.github.com/repositories/123456/check-suites/789",
    "conclusion": "success"
  }
}
```

CI の完了が 12:08:59 で、コマンドが終わったのが 12:09:00 でした。ほぼ待ち時間なしです。

結果だけ欲しいときは `--jq .data.conclusion` を付けると、`success` や `failure` だけになります。

## gh run watch は API を何回叩いていたのか

同じ CI を `gh run watch` でも同時に待って、`GH_DEBUG=api` で通信を数えてみました。

| 項目 | 結果 |
| --- | --- |
| 待った時間 | 約3分45秒 |
| API へのリクエスト | 210回 |
| レート制限の消費（X-Ratelimit-Used） | 24 → 231 |

4分弱待っただけで210回です。思ったより叩いていました...。

3秒おきなのに多いなと思って中身を見たら、1回の更新で下記の4つを取りにいっていました。

- run の状態
- ジョブの一覧
- ワークフローの情報
- アノテーション

アノテーションは、実行中のジョブごとに毎回取り直していました。なので、ジョブがたくさん並列で走る CI だともっと増えるはずです。

上限は1時間5,000回なので、1本待つくらいなら全然問題ないです。ただ、このペースを1時間に直すと3,300回くらいになるので、エージェントを並べて2本同時に待たせ続けると計算上は超えます。

ちなみに `--interval 30` を付ければ、回数はかなり減らせます。`gh event listen` が使えない場合は、とりあえずこれだけでも付けておくと良いと思います。

## 待てるイベント

v2.108.0 の時点では、下記の6つです。どれも頭に `com.github.pull_request.` が付きます。

| イベント | いつ届くか |
| --- | --- |
| `check_suite.status.changed.v1` | CI などの check suite が完了した |
| `review.submitted.v1` | レビューが提出された |
| `comment.created.v1` | PR にコメントが付いた（v2.108.0 から） |
| `state.changed.v1` | マージ、クローズ、ドラフト化など |
| `head.changed.v1` | push などで先頭のコミットが変わった |
| `merge_conflict.v1` | コンフリクトした |

デフォルトだと1件届いたら終了します。複数待つなら `--count`、ずっと待つなら `--follow` です。`--timeout` で時間切れになったときは、終了コードが 8 になります。

## 気をつけること

### 待ち始める前のイベントは届かない

一番ハマりそうなのがここです。`Listening for events.` が出る前に CI が終わっていると、来ないイベントをずっと待つことになります。

なので、先に `gh event listen` を動かしておいて、そのあとに `gh pr checks` で今の状態を見る、という順番が良いです。`--timeout` も付けておくと安心です。

### 「CI が全部終わった」というイベントは無い

check suite ごとに1件ずつ届くので、ワークフローが複数ある PR だと、1件届いても残りがまだ動いていることがあります。届くたびに `gh pr checks` を見て、まだ終わっていなければもう一度待つ、という使い方になります。

同じイベントが2回届いたり、順番が入れ替わったりすることもあるらしいです。イベントは「何か変わったよ」の合図くらいに思っておいて、状態は毎回取り直すのが良さそうです。

### 購読が残る

コマンドが終わっても、GitHub 側には購読（subscription）が残ります。24時間で勝手に消えますが、1ユーザー100個までなので、気になる場合は消しておきましょう。

```bash
gh event subscription list
gh event subscription delete <id>
```

### PR しか待てない

個人的にはこれが一番惜しいところでした。

自分がよく待っているのは、PR をマージしたあとに main で走るデプロイです。PR の CI は通ったのにデプロイだけ落ちていた、ということが前にあったので、Claude Code には「マージしたらデプロイの完了まで見届けて」とお願いしています。

でも `--resource` に渡せるのは今のところ PR の URL だけなので、main のデプロイ待ちは引き続き `gh run watch` です。う〜ん惜しい。

```bash
gh run watch <run-id> --interval 30 --exit-status
```

## エージェントには gh が勝手に教えてくれる

地味に面白かったのがこれです。Claude Code から `gh pr view` や `gh run watch` を叩くと、下記のようなヒントが出ます。

```text
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/OWNER/REPO/pull/123 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
```

エージェントから呼ばれたときだけ出るみたいです。CLI がエージェント向けに使い方を案内してくれる時代になったんですね...。`CLAUDE.md` にわざわざ書かなくても、gh を新しくしておけば自分で気づいてくれるかもです。

## 感想

自分の場合は、下記の使い分けになりそうです。

- PR の CI やレビューを待つ: `gh event listen`
- マージ後のデプロイを待つ: `gh run watch --interval 30`

CI よりも、いつ来るかわからないレビューやコメントを待つ方が効果は大きいかなと思ってます。何時間もポーリングさせるのは、さすがにもったいないので。

## おわりに

今回の記事では、`gh event listen` で PR の CI を待ってみた話について書きました。

まだプレビューなので、イベントの種類や上限は変わるかもしれません。main のワークフローも待てるようになったら、デプロイ待ちも全部こっちに寄せたいなと思っています（お願いします GitHub さん）。

## 参考文献

[https://docs.github.com/en/integrations/how-tos/using-github-event-streams](<https://docs.github.com/en/integrations/how-tos/using-github-event-streams>)

[https://github.blog/changelog/2026-11-17-github-event-streams-is-now-in-preview](<https://github.blog/changelog/2026-11-17-github-event-streams-is-now-in-preview>)

[https://github.blog/changelog/2026-11-18-wait-for-pull-request-events-with-github-cli/](<https://github.blog/changelog/2026-11-18-wait-for-pull-request-events-with-github-cli/>)

[https://github.com/cli/cli/releases/tag/v2.105.0](<https://github.com/cli/cli/releases/tag/v2.105.0>)

[https://github.com/cli/cli/releases/tag/v2.108.0](<https://github.com/cli/cli/releases/tag/v2.108.0>)

[https://github.com/cli/cli/pull/15081](<https://github.com/cli/cli/pull/15081>)
