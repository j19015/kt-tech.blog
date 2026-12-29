# 【設定・環境構築】herdr を実際に使ってみる — 「エージェントの状態が見える」は何ができることなのか

- URL: https://kt-tech.blog/blogs/herdr-agent-state-in-practice
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-08-23
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Claude Code, Terminal, macOS, 自動化

## この記事でわかること

- herdr の中身は agent_status という1つの値で、pane → tab → workspace に集約されること
- 「人の入力を待っている(blocked)」を herdr が自分で判定するので、画面の静止から推測しなくてよくなること
- agent explain で「どのルールが何にマッチしたか」まで読めること
- agent wait / agent prompt --wait で「終わるか、止まったら返す」を1行で書く方法
- ペインが小さいと入力待ちを idle と誤判定する、という実地で踏んだ条件

## 前提

herdr 0.8.0 / macOS / Claude Code を日常的に使っていること。前の2記事（どの層で戦っているか・どう積むか）を読んでいると繋がりますが、本記事単体でも読めます。

[前の記事](<https://kt-tech.blog/blogs/terminal-stack-for-coding-agents>)で Ghostty + herdr という構成に決めたんですが、正直に言うと、そのあとしばらく <strong>tmux と同じ使い方しかしてませんでした。</strong> ペインを割って、Claude Code を動かして、たまに `pane read` で覗く。それだけなら tmux でよかったわけで...。

herdr を入れる理由は「エージェントの状態が見える」ことのはずなんですが、その「見える」が具体的に何をしてくれるのかをわかってなかったんですよね。なので今回は実際に手を動かして、そこだけを掘ってみました。

先に結論を言うと、<strong>herdr の中身は </strong><strong>`agent_status`</strong><strong> というたった1つの値</strong>でした。で、これが tmux で自分が書いてた「画面が3秒止まったら入力待ちとみなす」みたいなヒューリスティックを、丸ごと要らなくしてくれます。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - `agent_status` の状態遷移を、実際に Claude Code を動かしながら観測する
> - herdr が「なぜその状態だと判断したか」を読む（`agent explain`）
> - 状態で待つ（`agent wait` / `agent prompt --wait`）を tmux のやり方と比べる
> - 実際に踏んだ、検知が当てにならなくなる条件

## 手を動かす前の状態

環境は herdr 0.8.0 で、`brew services` で常駐させてます。この記事の操作は全部 CLI（`herdr <subcommand>`）から叩いていて、画面をキーボードで操作したところはないです。

まず気づいたのが、<strong>サーバーが動いていればワークスペースもペインも CLI だけで作れる</strong>ことでした。TUI を開く必要すらないです。

```bash
herdr workspace create --cwd ~/path/to/repo --label "herdr-demo" --no-focus
```

返ってくる JSON が下記で、いきなり本題が出てきます。

```json
{
  "root_pane": { "pane_id": "w2:p1", "agent_status": "unknown", ... },
  "tab":       { "tab_id": "w2:t1", "agent_status": "unknown", ... },
  "workspace": { "workspace_id": "w2", "agent_status": "unknown", ... }
}
```

`agent_status` が<strong>ペイン・タブ・ワークスペースの3階層全部に付いてる</strong>んですよね。この時点で「あ、これが本体か」とわかりました。

## 状態を実際に動かしてみる

ペインにエージェントを起動します。`herdr agent start` は起動するコマンドを知っていて、`--kind` で種類を指定します。

```bash
herdr agent start demo-claude --kind claude --pane w2:p1
```

`--kind` に渡せる値が21種類もありました。

```text
pi, claude, codex, gemini, cursor, devin, agy, cline, omp, mastracode,
opencode, copilot, kimi, kiro, droid, amp, grok, hermes, kilo, qodercli, maki
```

起動直後に状態を見ると、下記のようになってました。

```text
demo-claude   w2:p1   blocked
```

画面を覗くと、Claude Code の workspace trust ダイアログで止まってました。<strong>こっちが何も教えてないのに、herdr が「人の入力を待っている」と判定してる。</strong> これはちょっと感動しました。ここが tmux との決定的な差だと思っていて、tmux でこれをやろうとすると、画面が変化しなくなったことから推測するしかないんですよね。

Enter を送って、状態が変わるのを待ちます。

```bash
herdr agent send-keys demo-claude Enter
herdr agent wait demo-claude --until idle --timeout 60000
```

`wait` が返るまで <strong>558ms</strong> でした。自分が書いてた tmux 用のヘルパーは「画面が3秒静止したら入力待ちとみなす」という判定なので、そもそも 3秒待たないと何もわからない。しかも「入力待ち」なのか「まだ考えてる」のかは区別できないです。

そのあとプロンプトを投げて、状態を1秒おきに追ってみました。

```text
[01:41:53] idle
[01:41:56] working
[01:41:58] working
   …
[01:42:08] done
```

`working` の次が `idle` ではなく <strong>`done`</strong> なのが面白いところで、ターンが終わって出力が出た直後だけ `done` になって、そのあと `idle` に落ちます。「まだ読んでない結果がある」状態を分けて持ってるんですね。

> 図: herdr が持っているのは、ペインごとの agent_status という1つの値。これがタブ・ワークスペースへと「一番強い状態」で集約されるので、サイドバーを見れば手を止めているエージェントが一目で分かる。tmux にはこの層が無いので、同じことをやるには画面の静止などから自分で推測することになる。（図は記事ページで表示しています）

3つのエージェントを別々の状態にして並べると、サイドバーはこうなります。

![herdr のサイドバー。3つのエージェントが working（琥珀の●）・idle（緑の○）・blocked（赤の●）で並んでいる](https://img.kt-tech.blog/images/posts/herdr-agent-state-in-practice/herdr-agents.webp)

上から `working`（琥珀の●）、`idle`（緑の○）、`blocked`（赤の●）です。<strong>赤を探せばいい</strong>、というのがこの機能の実用上の意味かなと思ってます。5つ走らせてて1つが許可待ちで止まってる、というのが画面を読まずにわかる。

全体だと下記のように見えます。左が状態一覧、右が3つのペイン（作業中の Claude Code、終わった Claude Code、信頼ダイアログで止まっている Claude Code）。

![herdr の全体画面。左サイドバーに3つのエージェントの状態、右に3つのペインが並んでいる](https://img.kt-tech.blog/images/posts/herdr-agent-state-in-practice/herdr-tui.webp)

## 「なぜその状態なのか」が読める

ここが一番よかったところです。`herdr agent explain` を叩くと、判定の根拠が出てきます。

```text
agent: claude
state: idle
manifest: remote:~/.local/state/herdr/agent-detection/remote/claude.toml 2026.08.21.1
rule: live_prompt_box (region=prompt_box_body priority=950)
evidence: "❯\n"
```

<strong>どのマニフェストの、どのルールが、何にマッチしたか</strong>まで返ってくるんです。状態がおかしいときに「herdr がバグってる」で終わらせずに済むので、これはかなりありがたい。

マニフェストの実体は `~/.local/state/herdr/agent-detection/remote/` にあって、エージェント種別ごとの TOML が19個入ってました。`claude.toml` を覗くと、優先度付きのルールが16本あります。

```toml
[[rules]]
id = "osc_title_working"
state = "working"
priority = 1100
region = "osc_title"
regex = ['^[\x{2800}-\x{28FF}\x{25D0}-\x{25D3}] ']
```

最優先（priority 1100）が <strong>OSC タイトルに出るスピナー文字</strong>を見るルールでした。Claude Code は端末のタイトルに点字ブロック（`⠋⠙⠹…`）のスピナーを書いてるので、画面本文を読まずにタイトルだけで「動いてる」と判定できる。うまいなと思いました。

`region` の種類も面白くて、下記のように分かれてます。

| region | 何を見るか |
| --- | --- |
| `osc_title` / `osc_progress` | 端末のタイトルやプログレス（本文を読まない） |
| `prompt_box_body` | 入力欄の中身 |
| `after_last_horizontal_rule` | 最後の区切り線から下（ダイアログが出る場所） |
| `bottom_non_empty_lines(N)` | 末尾 N 行の空でない行 |
| `last_non_empty_above_prompt_box` | 入力欄の直上 |
| `whole_recent` | 直近の画面全体 |

`blocked` を判定するルールは5本あって、許可プロンプト・確認フォーム・動的ワークフローの確認とかを個別に見てます。

```toml
[[rules]]
id = "bash_permission_prompt"
state = "blocked"
priority = 850
region = "whole_recent"
contains = ["do you want to proceed?"]
any = [
  { contains = ["bash command"] },
  { contains = ["tab to amend"] },
  { contains = ["ctrl+e to explain"] },
]
```

なので herdr は汎用的に賢いというより、<strong>エージェントごとの画面の癖を知識として持っている</strong>という感じです。`claude.toml` だけ更新日が新しかった（他が8月14日で claude が8月21日）のも納得で、Claude Code の UI が変わるたびに追従が要るということでもあります。裏を返すと<strong>メンテが追いつかなくなった瞬間に壊れる</strong>ので、ここは後の落とし穴の話につながります。

## 状態で待つ

実用上一番効くのがこれです。プロンプトを投げて、終わるまで待つ、が1行で書けます。

```bash
herdr agent prompt demo-claude "app.py に docstring を1行足して" --wait --until idle --until blocked
```

`--until` を複数書けるので、「終わったか、許可待ちで止まったら返ってきて」が表現できます。実測だと 13.4 秒後に `idle` で返ってきました。

これが tmux との差で、自分の tmux ヘルパーは結局下記のような作りでした。

```bash
# 前面プロセスがシェルに戻ったか？ → REPL や対話型エージェントでは戻らない
# 画面が IDLE_SEC 秒変化しないか？  → 「入力待ち」と「熟考中」を区別できない
```

<strong>推測をやめられる</strong>のが `agent wait` の価値かなと思ってます。特に「許可待ちで止まった」を検知できるのが大きくて、投げっぱなしで放置しても、止まったところで気づけます。

返ってきた JSON には Claude Code 側のセッション ID も入っていました。

```json
"agent_session": { "agent": "claude", "kind": "id", "value": "da50f3b9-f03b-46a0-b6bb-bcafb59b5e9c" }
```

ペインと Claude Code のセッションが紐づいているので、`claude --resume` 側の情報と突き合わせられます。

## 踏んだ落とし穴

ここからが実際に触らないとわからなかった部分です。

### 画面が小さいと検知が落ちる

一番ハマったのがこれでした。<strong>クライアントを1つも繋いでない状態だと、herdr のセッションは 54×23 という小さい既定サイズで動きます。</strong> この状態でモデル選択ピッカーを開くと、herdr は `idle` を返してきました。

```text
state: idle
rule: osc_title_idle (region=osc_title priority=250)
```

実際にはピッカーが開いてて入力待ちなのに、です。え、なんで？となったんですが、原因は単純で、ピッカーがペインより縦に長く、<strong>判定に必要な </strong><strong>`Esc to cancel`</strong><strong> などの行が画面外に押し出されていた</strong>から。優先度の高いルールがどれもマッチせず、優先度250の「タイトルが `✳ Claude Code` だから idle」に落ちてたという感じです。

クライアントを繋いでペインが 48行になると、同じ画面でちゃんと別のルールを拾いました。

<strong>検知の根拠は「いま画面に出ている文字列」なので、ペインの大きさで結果が変わる。</strong> `agent wait` で自動化を組むなら、ヘッドレスで小さいまま回さないほうがいいです。ここは正直、事前には全然想像してませんでした。

### モデルピッカーは意図的に検知対象外

上のを大きい画面で試したら、今度は下記のようになりました。

```text
state: unknown
rule: model_picker_menu (region=whole_recent priority=900)
skipped_update_reason: matched_rule:model_picker_menu
```

`blocked` ではなく <strong>`unknown`</strong><strong> にして状態更新をスキップ</strong>しています。モデルピッカーは「エージェントが人を待ってる」んじゃなくて「人が自分で開いた UI」なので、blocked 扱いしないという設計判断みたいです。`skipped_update_reason` まで返してくれるので、これも `explain` で追えます。

### agent wait は既定だと unknown を拾わない

`--until` を省略すると `idle` / `done` / `blocked` のいずれかで返ります。上のように `unknown` に落ちるケースがあるので、<strong>`unknown`</strong><strong> で止まると </strong><strong>`wait`</strong><strong> が返ってこない</strong>ことになります。`--timeout` は付けておいたほうが安全です。

## worktree との組み合わせ

もう一つ実用的だったのがこれです。

```bash
herdr worktree create --cwd ~/path/to/repo --branch feature/greet-i18n
```

1コマンドで <strong>git worktree を切って、そこを開いた新しいワークスペースまで作ります。</strong>

```text
$ git worktree list
/…/herdr-demo                                        f93248e [master]
/Users/…/.herdr/worktrees/herdr-demo/feature-greet-i18n  f93248e [feature/greet-i18n]
```

置き場所が `~/.herdr/worktrees/<repo>/<branch>` で、<strong>リポジトリの外</strong>なのがポイントです。ちょうど[前の記事](<https://kt-tech.blog/blogs/claude-code-remote-control-reliability-update>)で書いた Claude Code の Remote Control は `.claude/worktrees/` とリポジトリ内に切るので、そこは逆になっています。`.gitignore` を気にしなくていい代わりに、`git worktree list` を見ないと存在に気づきにくいです。

「1タスク1worktree」に別々のツールがそれぞれ辿り着いてるのは、それだけ並行作業で同じディレクトリを共有するのが事故りやすいということなんだろうなと思います。

## で、結局どう使うのか

実際に触ってみて、自分の中では下記のように整理できました。

<strong>効くのは、エージェントを2つ以上並行で回すとき。</strong> 1つしか動かしてないなら、その画面を見てればいいので herdr の状態検知は要らないです。3つ4つになった瞬間に「どれが止まってるか」を人間が巡回して確かめるのが辛くなって、そこで赤い●が効いてきます。

<strong>自動化を組むなら </strong><strong>`agent wait`</strong><strong> に寄せる。</strong> 「投げて、止まったら教えて」が1行で書けるので、`pane wait-output` で文字列を待つ書き方（[前の記事](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>)で自己マッチの罠を書いたやつ）より事故りにくいです。文字列を待つのは、エージェント以外のコマンド（ビルドやテスト）に取っておくのがよさそうです。

<strong>逆に、まだ使わなくていい場合</strong>もはっきりしました。SSH 先で作業するなら herdr は入ってないので tmux のままですし、エージェントが1つなら素の Ghostty で十分です。検知ルールがエージェントの UI 更新に追随する前提の仕組みなので、<strong>マイナーなエージェントを使ってるなら期待しすぎないほうがいい</strong>とも思いました（19個のマニフェストのうち、更新が新しいのは `claude.toml` だけでした）。

## まとめ

- herdr の中身は `agent_status` という1つの値。`unknown` / `idle` / `working` / `done` / `blocked` の5つで、pane → tab → workspace に集約される
- 「人の入力を待っている（`blocked`）」を自分で判定してくれるのが tmux との決定的な差。<strong>画面の静止から推測する必要がなくなる</strong>
- 判定はエージェント種別ごとの TOML マニフェスト（優先度付きルール）で、`agent explain` で根拠まで読める。最優先は OSC タイトルのスピナー
- ただし<strong>根拠は画面上の文字列</strong>なので、ペインが小さいと取りこぼす。ヘッドレスの既定 54×23 で回すと入力待ちを `idle` と誤判定した
- `agent wait` / `agent prompt --wait` で「終わるか、止まったら返す」が1行。`--timeout` は付けておく
- `herdr worktree create` は worktree とワークスペースを同時に作る。置き場はリポジトリ外の `~/.herdr/worktrees/`

入れただけで放置してたのはもったいなかったな、というのが正直な感想です。特に `explain` があるおかげで、ブラックボックスに見えてた部分がほぼ全部読めるようになりました。

## 参考リンク

- [herdr 公式サイト](<https://herdr.dev/>)
- [Ghostty・tmux・herdr・cmux をどう積むか（前の記事）](<https://kt-tech.blog/blogs/terminal-stack-for-coding-agents>)
- [Claude Code に対話コマンドを任せる（前の記事）](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>)
