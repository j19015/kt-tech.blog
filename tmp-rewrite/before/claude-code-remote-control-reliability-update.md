# 【設定・環境構築】Claude Code の Remote Control を一通り試す — 「一番直してほしい機能」が今日どこまで直ったか

- URL: https://kt-tech.blog/blogs/claude-code-remote-control-reliability-update
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-08-22
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Claude Code, Terminal, 自動化, macOS

## この記事でわかること

- 今日の Remote Control アップデートで実際に何が直ったのか（公式告知と CHANGELOG の対応）
- claude remote-control のサーバーモードで、手元のマシンが最大32セッションを配るサーバーになること
- --spawn=worktree を選ぶと、スマホから増やしたセッションが自動で別 worktree に隔離されること
- Remote Control と Claude Code on the web の、実行される場所の違い
- 実際に踏んだ落とし穴（workspace trust、デバイス確認、機能を止める環境変数）

## 前提

Claude Code v2.1.239 / Pro・Max・Team・Enterprise いずれかのプラン / 動作確認は macOS

今日(2026年8月22日)の朝、Claude Code の公式アカウント([@ClaudeDevs](<https://x.com/ClaudeDevs/status/2090933155847143498>))が Remote Control のアップデートを流していて。書き出しが「先月、Remote Control が一番直してほしい機能だと言われたので、信頼性に取り組んできた」という趣旨の一文で、要するに<strong>「壊れがちだったのは自覚してます」という告白から始まる告知</strong>なんですよね。

2月に出たときに一回触ってはいたんですが、正直「スマホからセッションを覗けるやつ」くらいの認識で止まってました。ちょうどいい機会なので、公式が挙げた改善点を CHANGELOG と突き合わせつつ、手元で一通り動かしてみようと思います。

結論から言うと、<strong>もう覗くだけの機能じゃなくなってました。</strong> 手元のマシンが「セッションを配るサーバー」になる方向に寄っていて、ここは正直まだあまり知られてない気がしてます。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - 今日の告知5点を、CHANGELOG の実際の記述と突き合わせる
> - `claude remote-control` のサーバーモードを実際に起動して、挙動を確かめる
> - `--spawn=worktree` でセッションが隔離されることを、ファイルとブランチで検証する
> - 使えなくなる条件を洗い出す

> **ポイント**
>
> <strong>2026年12月の追記</strong>
> 検証したのは v2.1.239 で、2026年12月5日時点の Claude Code の最新は 2.1.337 です。その後に変わったところは公式ドキュメントと CHANGELOG で確かめて、該当する箇所に追記しておきました。workspace trust の確認、spawn モードの聞かれ方、使えなくなる環境変数あたりが変わってます。

## 今日の告知は何を直したと言っているのか

公式スレッドで挙がっていたのは、ざっくり下記の5点です(意訳)。

1. <strong>スマホから直接セッションを開始できる</strong> — Remote Control が動いているマシンが Code タブ上部に「デバイスカード」として並び、タップしてディレクトリを選ぶとそのマシンで始まる
1. <strong>スマホと手元の同期が正確になった</strong> — ラップトップ側でセッションを再開してもスマホ側が勝手にアーカイブされない。逆に Claude Code が終了したら数秒でオフライン表示になる
1. <strong>切断しても自動で戻る</strong> — ラップトップを閉じたり Wi-Fi を切り替えたりしても再接続される
1. <strong>モデルと effort level がスマホと CLI で同期する</strong> — iOS で重いセッションを開くのも速くなった
1. <strong>スマホからのスラッシュコマンドが改善</strong> — `/clear` はスマホ側の表示をリセット、`/compact` は圧縮マーカーを表示、`/diff` はネイティブの差分シートを開く

告知の一行だとどうしても丸まっちゃうので、`~/.claude/cache/changelog.md` の実際の記述と並べてみます。ここを見ると「何が壊れていたのか」が割と具体的に分かるんですよね。

| 告知の一行 | CHANGELOG 側の記述(要約) | バージョン |
| --- | --- | --- |
| 切断しても自動で戻る | ネットワークの瞬断のあと約30分は再接続を試み続ける／1時間に数回の瞬断で落ちなくなった | 2.1.232 |
| 切断しても自動で戻る | ネットワーク edge・VPN・プロキシからの短時間の <strong>HTTP 403</strong> を最大3分許容する。ブロックが続く場合は「誰が拒否したか」を名指しする | 2.1.238 |
| 切断しても自動で戻る | 瞬断でサインイン更新が遅れたときに `login expired` で切れていたのを、リトライして繋ぎ続けるよう修正 | 2.1.238 |
| 同期が正確になった | CLI やターミナルが終了したら数秒以内にセッションをオフライン扱いにする | 2.1.236 |
| 同期が正確になった | Desktop / IDE 起点のセッションが、ローカル側を再開するたび `claude.ai` に新規セッションとして増えていたのを、既存セッションに再アタッチするよう修正 | 2.1.232 |
| モデル / effort の同期 | スマホや web でのモデル選択がターミナル側に反映されるよう修正 | 2.1.238 |
| モデル / effort の同期 | スマホや web の effort コントロールでの選択が、ターミナル / Desktop 側のセッションに適用される | 2.1.234 |

「自動で再接続」の一行の裏に、<strong>瞬断・403・トークン更新という別々の failure mode の修正が3つ入っている</strong>のが分かります。ここまで細かく直しに来てるってことは、逆に言えばそれだけ落ちてたってことでもあって...笑

ちなみに1番目の「デバイスカード」はモバイルアプリ側の変更で、この記事を書いている時点では[公式ドキュメント](<https://code.claude.com/docs/en/remote-control>)にまだ載ってません。自分はスマホでは確認できていないので、ここだけは告知ベースの情報として読んでもらえると助かります。ここから下は全部、手元(macOS / Claude Code v2.1.239)で実際に動かした結果です。

## そもそも何をしている機能なのか

同じ `claude.ai/code` の画面を使うので Claude Code on the web と混同しがちなんですが、<strong>実行される場所が違います。</strong>

> 図: 同じ claude.ai/code の画面でも、実行される場所が違う。Remote Control は手元の claude プロセスがそのまま動き続け、スマホやブラウザはその窓になる。接続は手元から外向きに張るので、マシン側でポートを開ける必要はない。（図は記事ページで表示しています）

Remote Control のほうは、手元の `claude` プロセスがそのまま動き続けます。スマホやブラウザは、そのプロセスに繋がった窓みたいなものです。なので、ローカルの MCP サーバーも、未コミットの変更も、`.claude/` の設定もそのまま効きます。

接続の向きも地味に大事で、<strong>手元のマシンからの外向き HTTPS だけ</strong>で成り立ってます。マシン側でポートを開ける必要もないし、ルーターに穴を開ける必要もないです。マシンが Anthropic の API に登録して、そこから仕事を取りに行く形なんですよね。

ただし、<strong>繋がっている間はトランスクリプト(会話・ツール実行の記録)が Anthropic のサーバーに保存されます。</strong> 端末をまたいで会話を同期したり、切断から復帰したりするのに必要な仕組みなので、ここはまぁ避けられないです。実行とファイルアクセスは手元のままですが、「会話の中身は手元だけに留まる」わけではない、というのは一応押さえておいた方がいいと思います。ちなみに、組織で Zero Data Retention を要求しているなら、そもそも Remote Control は有効化できません。

## 入り口は3つある

用途で使い分ける感じです。

```bash
# 1. サーバーモード: 常駐して、複数セッションを配る
claude remote-control

# 2. 対話セッション + Remote Control: 手元でも打てるし、スマホからも打てる
claude --remote-control        # --rc でも可

# 3. 今動いているセッションを、途中からリモートに開放する
/remote-control                # /rc でも可
```

個人的には3番目が一番使う気がしてます。手元で走らせていた作業が長引いたときに `/rc` って打てば、会話履歴を引き継いだままスマホから続けられます。これは結構ありがたい。ターミナルのフッターに `/rc active` というインジケータが出て、そこがそのままセッションへのリンクになってます。

VS Code 拡張からも `/remote-control` で同じことができます(名前の指定と QR 表示だけは CLI 限定)。

## サーバーモードを動かしてみる

今回のメインはこれです。とりあえず適当な git リポジトリを作って起動してみます。

...起動した瞬間いきなり怒られました。笑

```text
$ claude remote-control --name "rc-demo"
Error: Workspace not trusted. Please run `claude` in /…/rc-demo first to
review and accept the workspace trust dialog.
```

これはドキュメントにも書いてある挙動で、<strong>サーバーモードは workspace trust のダイアログを出せない</strong>みたいです。なので、先に一回 `claude` を素で起動して信頼を通しておく必要があります。ホームディレクトリだと信頼が保存されないので、必ずプロジェクトのディレクトリで起動しましょう。

> **ポイント**
>
> <strong>2026年12月の追記</strong>
> v2.1.284 からは、信頼していないフォルダで起動すると端末上で `Trust <directory>? [y/N]` と聞いてくれます(ありがたい)。エラーで終了するのは、CI みたいに標準入出力が端末じゃないときだけです。答えは保存されますが、ホームディレクトリだけは今も保存されません。

信頼を通してからもう一回実行すると、今度は spawn モードを聞かれました。

```text
Remote Control is launching in spawn mode, which lets you start new sessions
in this project from claude.ai/code or the Claude mobile app.
Spawn mode for this project:
  [1] same-dir — sessions share the current directory (default)
  [2] worktree — each session gets an isolated git worktree
This can be changed later or explicitly set with --spawn=same-dir or --spawn=worktree.
Choose [1/2] (default: 1): 2
```

`2` を選ぶと繋がりました。

```text
·✔︎· Connected · rc-demo
    Capacity: 1/32 · New sessions will be created in an isolated worktree
    rc-demo
Continue coding in the Claude mobile app or https://claude.ai/code?environment=env_xxxxxxxxxxxx
space to show QR code · w to toggle spawn mode
```

`Capacity: 1/32` の「32」が、この機能の性格をよく表してると思います。<strong>1つの </strong><strong>`claude remote-control`</strong><strong> プロセスが、既定で最大32セッションを抱えられます。</strong> スペースキーを押すとその場で QR コードが出るので、スマホからはそれを読めば繋がります(ターミナルにアスキーアートで描画されます。地味に便利)。`w` を押せば、同じプロセスのまま spawn モードを切り替えられます。

> **ポイント**
>
> <strong>2026年12月の追記</strong>
> 今は spawn モードを聞かれるのはそのフォルダで初めて起動したときだけで、選んだモードはフォルダごとに保存されます。1セッションだけを受け付ける `session` モードもあって、セッション数の上限は `--capacity` で変えられます。ちなみにサーバーモードは `claude rc` でも起動できます。

> 図: サーバーモードは1つのプロセスが複数セッションを抱える。--spawn=worktree なら、スマホから増やしたセッションはそれぞれ別の git worktree に降りるので、同じリポジトリを並行で触っても衝突しない。（図は記事ページで表示しています）

## スマホ / ブラウザから投げると、worktree に降りる

ブラウザで `claude.ai/code` を開くと、サイドバーに `rc-demo` が出てました。とりあえずプロンプトを投げてみます。

```text
calc.py に subtract(a, b) 関数を追加して、pwd と git branch --show-current の結果も教えて
```

投げた直後にターミナル側を見ると、セッションが増えてました。

```text
·✔︎· Connected · rc-demo
    Capacity: 2/32 · New sessions will be created in an isolated worktree
    rc-demo
    subtract 関数を calc.py に追加
```

そして手元のリポジトリでは、worktree が勝手に生えてました。

```text
$ git worktree list
/…/rc-demo                                        6a39eb5 [master]
/…/rc-demo/.claude/worktrees/bridge-cse_xxxxxxxx  6a39eb5 [worktree-bridge-cse_xxxxxxxx] locked
```

ブラウザ側から返ってきた答えが下記です。

```text
pwd: /…/rc-demo/.claude/worktrees/bridge-cse_xxxxxxxx
git branch --show-current: worktree-bridge-cse_xxxxxxxx
```

ファイルを確認してみると、ちゃんと意図どおり隔離されてました。お、動いた。

```python
# worktree 側の calc.py
def add(a, b):
    return a + b

def subtract(a, b):
    return a - b
```

```python
# 元のディレクトリの calc.py（触られていない）
def add(a, b):
    return a + b
```

なので、<strong>スマホから思いつきでタスクを投げても、手元で開いているブランチは巻き込まれません。</strong> ここが `--spawn=worktree` の一番おいしいところかなと思ってます。移動中にタスクを3つ投げて、帰ってきたら3本のブランチが出来ている、みたいな使い方が想定されてるんだろうなと(多分)。

逆に既定の `same-dir` は全セッションが同じディレクトリを共有するので、並行で走らせると普通に衝突します。複数投げる前提なら、個人的には `worktree` 一択かなと思います。

ちなみに、起動時に作られる1つ目のセッションだけは worktree じゃなくてカレントディレクトリに残ります。`--no-create-session-in-dir` を付ければ、それも作らずに始められます。

権限のプロンプトはブラウザ側に転送されてきます。`Claudeにcalc.pyの編集を許可しますか?` という確認が、対象のフルパス付きで出てきます。パスが `.claude/worktrees/bridge-…/calc.py` になっているので、<strong>どの worktree で何をしようとしてるのかが承認前に分かります。</strong> これが同じディレクトリを共有してると、承認しても何が起きるか読めないんですよね。

![claude.ai/code に転送されてきた権限プロンプト。編集対象のパスが .claude/worktrees/bridge-… 配下になっている](https://img.kt-tech.blog/images/posts/claude-code-remote-control-reliability-update/permission-prompt.webp)

## 途中でデバイス確認に止められた

試してる最中に、ブラウザ側で急にこれが出ました。正直ちょっとびっくりしました。

> **メモ**
>
> デバイスを確認するために再度サインインしてください

これは <strong>Trusted Devices</strong> の仕組みです。ドキュメント上は Team / Enterprise 向けのベータで、有効になっていると「登録済みのデバイス」かつ「18時間以内のサインイン」の両方を満たさないと、Remote Control セッションを見ることも操作することもできません。普段は Face ID / Touch ID / Windows Hello / パスキーでの確認が挟まるだけ、という設計みたいです。生体情報そのものは Anthropic に送られず、保存されるのはデバイスの公開鍵とプラットフォーム名などのメタデータだけ、とちゃんと明記されてます。

面白かったのは、ここで「今はしない」を選んでも<strong>セッション自体は止まらなかった</strong>ことです。タスクはそのまま worktree の中で完走してました。あくまで「その端末から見る／操作する」ための確認なんですね。

あと、ターミナル側(Claude Code を動かしているマシン)は CLI にサインインした時点で自動的に資格情報を受け取るので、別で登録する手順はないです。

## セッション同士が名前で呼べるようになっていた

もう一つ、Remote Control に相乗りしている機能があって、それが<strong>セッション間メッセージング</strong>です。前に[別の記事](<https://kt-tech.blog/blogs/claude-code-cross-session-messaging>)で書いたんですが、そのときから結構状況が変わってました。

まず `/list-agents` を叩くと、今は下記のように返ってきます。

```text
This session is tax-invoice-automation-project-39 [36cc93] — the name other
sessions use to message it

Peer sessions (48):
  rc-demo-40 [388df4]  ·  interactive  ·  tmux rcdemo:@0.%0  ·  started 31s ago
  <別マシンのセッション> [xxxxxx]  ·  Remote Control  ·  offline
  <クラウドのセッション> [xxxxxx]  ·  cloud  ·  idle
  …
```

1行目の「<strong>このセッション自身の名前</strong>」は今日(v2.1.239)入ったものです。前は自分の名前が分からなくて、自分宛てに送ろうとすると「そんなエージェントは無い」と言われてました。ローカルのセッションには tmux のペイン位置まで出ていて、同じ名前のセッションも区別がつくようになってます。これはかなり嬉しい。

あと前の記事で「<strong>名前だけでは送れない、</strong><strong>`name [hash]`</strong><strong> の形が要る</strong>」と書いたんですが、これも変わってました。実際に ref なしのベア名で送ってみると、普通に通ります。

```text
SendMessage → to: "rc-demo-40"
{"success": true, "message": "… → rc-demo-40 (another Claude session on this
 machine; it is also connected via Remote Control)"}
```

返信もちゃんと返ってきました！

```text
<cross-session-message from="uds:/tmp/cc-socks/91108.sock" from-name="rc-demo-40">
pwd: /…/scratchpad/rc-demo
セッション名: rc-demo-40 [388df4]
</cross-session-message>
```

同じマシン同士は Unix ドメインソケット直結なので、Anthropic のサーバーは経由しません。<strong>別マシンやクラウドのセッションに届けるときだけ、Remote Control の接続に相乗りして中継される</strong>という構造になってます。裏を返すと、別マシンのセッションを名前で呼べるのは「相手も自分も Remote Control に繋がっている間だけ」ということでもあります。`/list-agents` に `offline` が大量に並ぶのはそのせいみたいです。

ちなみに、Windows のネイティブ環境でこれが使えるようになったのも今日からです(それまでは macOS / Linux / WSL2 のみ)。

## 使えない条件が割とある

正直ここが一番ハマりどころだと思います。Remote Control は下記のどれかに当たると、単純に使えません。

- <strong>API キー認証</strong> — `ANTHROPIC_API_KEY` / `apiKeyHelper` / `ANTHROPIC_AUTH_TOKEN` のいずれかが設定されていると、`claude.ai` のログインが別にあっても無効になります。`/login` での `claude.ai` 認証が必須
- <strong>Bedrock / Google Cloud の Agent Platform / Microsoft Foundry</strong> — 不可
- <strong>`ANTHROPIC_BASE_URL`</strong><strong> が </strong><strong>`api.anthropic.com`</strong><strong> 以外を向いている</strong> — LLM ゲートウェイやプロキシ経由だと不可。v2.1.196 より前は通っていたので、アップデートで急に使えなくなった人がいるかもしれません
- <strong>機能フラグや通信を止める環境変数</strong> — `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` か `CLAUDE_CODE_DISABLE_FEATURE_FLAGS` が立っていると使えません。検証した v2.1.239 では `DISABLE_TELEMETRY` や `DO_NOT_TRACK` でも止まっていましたが、v2.1.283 からはこの2つだけなら使えます（2026年12月追記）。組織が Trusted Devices を必須にしている場合は、今も外す必要があります
- <strong>Claude apps gateway 経由のサインイン</strong> — 不可（2026年12月追記）
- <strong>Zero Data Retention</strong> などのコンプライアンス要件がある組織 — 有効化できません
- <strong>workspace trust 未承認のディレクトリ</strong> — v2.1.239 では前述のとおりエラーになりました。v2.1.284 からは端末上で確認されるので、止まるのは標準入出力が端末でないときだけです

あと運用上の制約として、<strong>ローカルの </strong><strong>`claude`</strong><strong> プロセスが死んだらセッションも止まります。</strong> SSH 先で動かすなら `tmux` や `screen` の中で起動しておかないと、切断した瞬間に終わります。サーバーモードは Ctrl+C で止めても約4時間は `claude remote-control --continue` で戻せますが、それを過ぎたら新規セッションになっちゃいます。

## どれを使うべきか

手元を離れて Claude Code を動かす手段が正直増えすぎてて自分でも混乱してきたので、一旦整理しておきます。

|  | 何がきっかけで動くか | どこで実行されるか | 向いている場面 |
| --- | --- | --- | --- |
| <strong>Remote Control</strong> | 動いているセッションをスマホ / ブラウザから操作 | 手元のマシン | 作業中のものを別デバイスから続ける |
| <strong>Claude Code on the web</strong> | web からタスクを投げる | Anthropic のクラウド | ローカル環境が要らない作業、clone してないリポジトリ |
| <strong>Dispatch</strong> | スマホアプリからタスクを送る | 手元のマシン(Desktop) | 外出先から丸投げする |
| <strong>Channels</strong> | Telegram / Discord / 自前サーバーからのイベント | 手元のマシン | CI 失敗やチャットへの自動反応 |
| <strong>Slack</strong> | チャンネルで `@Claude` | Anthropic のクラウド | チームでの PR・レビュー |
| <strong>スケジュール実行</strong> | 時刻 | CLI / Desktop / クラウド | 定期実行 |

Remote Control の立ち位置は「<strong>すでに動いているものを、別のデバイスから引き継ぐ</strong>」ところかなと思います。ゼロから投げたいだけなら、on the web か Dispatch の方が素直だと思います。

## まとめ

- 今日のアップデートは、瞬断・403・トークン更新まわりの<strong>接続の粘り強さ</strong>と、スマホ / 手元の<strong>状態同期のズレ</strong>を潰しにきたもの。告知の一行の裏に複数の修正が入っている
- `claude remote-control` のサーバーモードは、手元のマシンを最大32セッションのサーバーにする。`--spawn=worktree` を選べば、スマホから増やしたセッションが自動で別 worktree に隔離される
- 実行もファイルアクセスも手元のまま。ただし<strong>トランスクリプトは Anthropic のサーバーに保存される</strong>
- セッション間メッセージングはベア名で送れるようになり、自分自身の名前も分かるようになった。ただし別マシンに届くのは互いに Remote Control に繋がっている間だけ
- API キー認証・カスタム `ANTHROPIC_BASE_URL`・機能フラグや通信を止める環境変数のいずれかに当たると、そもそも使えない

「スマホから覗く機能」だと思ってしばらく触らずにいたんですが、`--spawn=worktree` は普通に自分の作業フローに組み込めそうだなと思いました。移動中に思いついたやつを投げておいて、帰ったらブランチが3本できてる、みたいな。

## 参考リンク

- [Remote Control（公式ドキュメント）](<https://code.claude.com/docs/en/remote-control>)
- [Cross-session messaging（公式ドキュメント）](<https://code.claude.com/docs/en/cross-session-messaging>)
- [今日のアップデート告知（@ClaudeDevs）](<https://x.com/ClaudeDevs/status/2090933155847143498>)
- [Claude Code のセッション同士を会話させる（前の記事）](<https://kt-tech.blog/blogs/claude-code-cross-session-messaging>)
