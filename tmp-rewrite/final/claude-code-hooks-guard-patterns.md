# 【実装】Claude Code の hook で事故を未然に防ぐ — PreToolUse / PostToolUse ガードの実装パターン（連載 第2回）

- URL: https://kt-tech.blog/blogs/claude-code-hooks-guard-patterns
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-05-20
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Claude Code

## この記事でわかること

- hook の入出力契約（stdin の JSON、exit 2 = Claude に届く、exit 1 = ユーザーにしか見えない）
- SessionStart で起動時にルールを 1 行注入し、会話が長くなっても忘れにくくするやり方
- PreToolUse で .env Read や terraform apply を「コマンド + ターゲット」の AND 条件で止める書き方
- permissions の deny と hook を二重化する意味

## 前提

Claude Code の公式ドキュメント（Hooks）を一度眺めていること / shell と jq の基本 / 連載第1回を読んで .claude/settings.json の hooks 配線を見ていると読みやすいです

> <strong>概要</strong>: 連載第1回で「.claude/ は土台・ガード・拡張の3層で設計する」と書きました。今回はその中で一番「事故防止」に効くガード層 = hooks の話です。.env の Read を二重で止める、terraform apply を経路付きでブロックする、commit に混ざった Claude の署名を見つける、起動時に context を 1 行差し込む、の 4 つの hook をコード付きで見ていきます。

## はじめに

Claude Code の permissions は便利なんですが、`deny` ルールだけに頼っていると普通に漏れるケースがあります。

- `Bash(terraform apply:*)` を deny しても、`bash -c 'cd terraform/dev && terraform apply'` のように別のシェルに渡されると matcher にひっかからない（`&&` や `;` でつないだだけなら、1 つずつ分けて照合されるので止まります）
- `.env` は deny していても、`grep -r` やスクリプトの中から読まれると止められない
- `git commit` はコマンド自体は無害なので permissions では手出ししにくいが、<strong>中身</strong>のメッセージに Claude の署名が混ざることがある

こういう、コマンド名のマッチングだけだと足りないケースには hook を使います。hook は tool を呼ぶ前後に shell スクリプトを挟む機能で、実際の tool input を JSON で受け取って判断できます。

この記事では、実際に運用している 4 つの hook を題材に、なんでそうしたか・コード・落とし穴を並べておきます。

---

## 1. hook の入出力の決まり

実装に入る前に、hook が Claude Code とどうやり取りするかを押さえておきます。ここを勘違いしていると、「起動してるっぽいのに何も起きない」という、デバッグしようがない状態にハマります。

```text
+-----------------------+        +-----------------------+
|   Claude Code         |        |   .claude/hooks/xx.sh |
|                       |        |                       |
|   tool を呼び出したい   | -----> | stdin で JSON を受け取る |
|   (Read / Bash / ...) |        | 中身を jq でパース      |
|                       | <----- | exit code + stderr で返す |
+-----------------------+        +-----------------------+
```

押さえるのは 3 つだけです。

<strong>入力</strong>: stdin に JSON が流れてきます。中身は hook の種類と matcher によって違いますが、`PreToolUse` では少なくとも `tool_input` フィールドにその tool の入力が入っています。`Read` なら `tool_input.file_path`、`Bash` なら `tool_input.command` みたいな感じで、jq で取り出します。

<strong>出力</strong>: exit code と stderr で伝えます。

| exit code | 意味 |
| --- | --- |
| 0 | OK。tool をそのまま進める。stderr は debug log にしか出ず、ユーザーにも Claude にも見えない |
| 1 | 非ブロッキング。tool は進む。stderr の 1 行目が transcript に出るが、<strong>見えるのはユーザーだけで Claude には渡らない</strong> |
| 2 | stderr のメッセージを <strong>Claude に渡す</strong>。PreToolUse ならそのうえで tool を中止する。<strong>PostToolUse は tool 実行後なので中止できず、警告として渡るだけ</strong> |

<strong>exit 1 と exit 2 のうち、Claude に届くのは exit 2 だけ</strong>です。ここを取り違えると、警告を出しているつもりなのに Claude には何も伝わっていない hook ができあがります。exit 2 で tool が止まるかどうかは、イベント側（PreToolUse か PostToolUse か）で決まります。

<strong>タイムアウト</strong>: settings.json で `timeout` を指定できます（秒）。超えると hook は kill されるので、重い処理は絶対に入れないでください。`Read` の PreToolUse などは Claude がファイルを読むたびに走るので、`timeout: 5` くらいに抑えておきます。

## 2. SessionStart — 起動時に context を 1 行注入する

4 つの中で一番シンプルなのに、一番効果があった hook です。SessionStart で今のブランチ・dirty 状態・ENV マーカーを 1 行で stdout に出すと、Claude Code がそれを会話の先頭に差し込んでくれます。

```bash
#!/usr/bin/env bash
# SessionStart hook — 起動時のコンテキストを 1 行で表示。絶対にブロックしない。
set -euo pipefail

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}"

branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "no-git")
last_commit=$(git log -1 --pretty=format:'%h %s' 2>/dev/null || echo "no-commit")
dirty=""
if ! git diff --quiet 2>/dev/null || ! git diff --cached --quiet 2>/dev/null; then
  dirty=" [DIRTY]"
fi

env_marker="local"
if [[ -f .env && "$(grep -E '^ENV=' .env 2>/dev/null | head -1)" == "ENV=development" ]]; then
  env_marker="dev"
fi

cat <<EOF
my-monorepo | branch: ${branch}${dirty} | env: ${env_marker} | last: ${last_commit}
Reminder: commits do not include Co-Authored-By lines (see CLAUDE.md).
Reminder: terraform/dev and terraform/prod are read-only without explicit user approval.
EOF
```

この hook は、状態を見せるというより、<strong>会話の最初にルールを置く</strong>ために使うのがコツです。特に下の 2 行の「Reminder:」が大事で、会話が長くなっても Claude がルールを忘れにくくなります。もちろん `CLAUDE.md` も読まれるんですが、SessionStart の 1 行は、Claude が「ついさっき見た」くらいの感覚で守ってくれる感じです。

SessionStart はブロックできないイベントなので、<strong>ここで exit 2 を返してもセッションは止まりません</strong>。stderr がユーザーに表示されるだけで、Claude には届かないです。`set -euo pipefail` も、「そもそも git リポジトリではないケース」に備えて `|| echo` で逃がしておくのが安全です。

## 3. PreToolUse(Read) — .env / secrets を exit 2 で遮断する

`matcher: "Read"` で hook を仕掛けて、`.env` / `secrets/` を読もうとしたらブロックします。

```bash
#!/usr/bin/env bash
# PreToolUse(Read) hook — env / secret ファイルの Read を遮断。
# settings.json の deny ルールとの二重化（defense-in-depth）。
set -euo pipefail

input=$(cat)
file_path=$(echo "$input" | jq -r '.tool_input.file_path // empty')

if [[ -z "$file_path" ]]; then
  exit 0
fi

base=$(basename "$file_path")

case "$base" in
  .env|.env.*|local.settings.json)
    echo "blocked by secret-guard: refusing to read env / secret file ($file_path)" >&2
    exit 2
    ;;
esac

case "$file_path" in
  */secrets/*|*/.ssh/*|*/credentials*)
    echo "blocked by secret-guard: path looks sensitive ($file_path)" >&2
    exit 2
    ;;
esac

exit 0
```

チェックは basename とフルパスの両方でやります。`.env` はどこにあっても basename で拾えますが、`.../secrets/db.json` のようなパスパターンはフルパスで case マッチする必要があります。

`exit 2` と同時に、stderr に理由も出します。Claude に「なんでブロックされたか」を伝えておかないと、同じファイルを何回も読みにいってループします。メッセージには `blocked by secret-guard:` みたいな prefix を付けて、どの hook が止めたのかも分かるようにしておきます。

settings.json の deny とも二重にしておきます。hook と permissions を両方付けるのは一見やりすぎに見えるんですが、permissions は glob マッチングの仕様上、複雑なパスだとすり抜けることがあります。hook なら shell で好きな判定が書けるので、<strong>単純なパターンは deny、複雑な判定は hook</strong> という分け方にしておくのが安全かなと思います。

## 4. PreToolUse(Bash) — 破壊コマンドを path 付きでブロックする

Bash 向けの hook は、コマンド名だけじゃなく、実際のシェル文字列に対してパターンマッチできるのがいいところです。`terraform apply` を deny しておけば `cd terraform/dev && terraform apply` も止まるんですが、`bash -c '...'` の中に入れられるとすり抜けちゃうので、hook で拾う必要があります。

```bash
#!/usr/bin/env bash
# PreToolUse(Bash) hook — 破壊コマンドを path 付きでブロック。
set -euo pipefail

input=$(cat)
cmd=$(echo "$input" | jq -r '.tool_input.command // empty')

if [[ -z "$cmd" ]]; then
  exit 0
fi

# 1. terraform/dev or terraform/prod に対する mutation をブロック。
if [[ "$cmd" =~ terraform[[:space:]]+(apply|destroy|import|state[[:space:]]+rm) ]] && \
   [[ "$cmd" =~ terraform/(dev|prod) ]]; then
  echo "blocked by bash-guard: terraform mutation against terraform/dev or terraform/prod is not allowed" >&2
  exit 2
fi

# 2. develop or main への force push をブロック。
if [[ "$cmd" =~ git[[:space:]]+push.*(--force|--force-with-lease|-f[[:space:]]) ]] && \
   [[ "$cmd" =~ (origin[[:space:]]+(develop|main|master)|HEAD:(develop|main|master)) ]]; then
  echo "blocked by bash-guard: force push to develop/main is not allowed" >&2
  exit 2
fi

# 3. rm -rf / or ~ / $HOME をブロック。
if [[ "$cmd" =~ rm[[:space:]]+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[[:space:]]+(/|~|\$HOME) ]]; then
  echo "blocked by bash-guard: rm -rf against / or \$HOME is never legitimate" >&2
  exit 2
fi

exit 0
```

この hook では、<strong>「コマンド + ターゲット」を AND 条件で見ています</strong>。`terraform apply` 自体はローカルの modules だと走らせたいこともあるので、「それが terraform/dev or terraform/prod に向いている」という条件も一緒に見ます。force push も同じで、 `develop` / `main` / `master` への push だけを止めて、feature ブランチの force push は通します。

正規表現は `[[ ... =~ ... ]]` で ERE を使います。bash の POSIX 拡張正規で、`(apply|destroy)` のような交代・`[[:space:]]` のような文字クラスが使えます。`grep -E` を pipe するよりも in-process の `[[ =~ ]]` の方が速いので、タイムアウト的にも安心です。

どの条件にも該当しなければ、ブロックせずに 0 で抜けます。hook は tool を呼ぶたびに走るので、該当しないコマンドはさっさと抜けるようにして、体感速度を落とさないようにします。

### permissions の deny / ask との棲み分け

bash-guard は permissions の deny とセットで考えると分かりやすいです。

- `Bash(rm -rf /*)` を deny — シンプルなコマンドを遮断
- `Bash(terraform apply:*)` を deny — prefix マッチで拾えるケースを遮断
- `bash-guard.sh` — シェルに埋め込まれたり、path 付きでのブロックをしたいケースを遮断

両方入れておくと、permissions をすり抜けたやつを hook で拾えます。

## 5. PostToolUse(Bash) — commit 署名を警告で検出する

PostToolUse は tool を実行したあとに走る hook です。よくあるのが「commit メッセージに Claude の署名が混ざっていたら警告する」やつです。

`CLAUDE.md` で「Co-Authored-By: Claude 等の署名を commit に含めない」と指示していても、会話が長くなると割と忘れられます。なので、人が見る前に機械的に見つけられるように PostToolUse を置いています。

```bash
#!/usr/bin/env bash
# PostToolUse(Bash) hook — commit メッセージに Claude 署名が混ざったら警告。
set -euo pipefail

input=$(cat)
cmd=$(echo "$input" | jq -r '.tool_input.command // empty')

# git commit 以外は見ない。
if [[ ! "$cmd" =~ git[[:space:]]+commit ]]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}"

# 直近の commit メッセージを見る。
last_msg=$(git log -1 --pretty=%B 2>/dev/null || true)

if echo "$last_msg" | grep -qiE '(Co-Authored-By:[[:space:]]*Claude|Generated with[[:space:]]+Claude)'; then
  cat >&2 <<EOF
strip-claude-signature: the latest commit contains a Claude-Code authorship line.
CLAUDE.md forbids this. Amend the commit before pushing:

  git commit --amend  # remove Co-Authored-By: Claude lines

(Last message preview)
$(echo "$last_msg" | sed -n '1,5p')
EOF
  # exit 2 で stderr を Claude に渡す。
  # PostToolUse なので tool は止まらない（commit はすでに実行済み）。
  exit 2
fi

exit 0
```

<strong>Claude に伝えたいなら exit 2 を使います</strong>。「止めたくないから exit 1」は直感的にはそう思うんですが間違いなので、公式ドキュメントの記述を引いておきます。

> To surface a warning to Claude from a `PostToolUse` or `PostToolUseFailure` hook, exit 2 instead so Claude sees the stderr even though the tool already ran.

- `exit 1`（および exit 2 以外の非ゼロ）は non-blocking エラー扱いで、stderr の 1 行目が transcript に `Failed with non-blocking status code:` という prefix 付きで出ます。ただしこれはユーザーが見るもので、Claude のコンテキストには入りません。なので「amend しろ」は Claude に届かないです
- `exit 2` は PostToolUse では tool をブロックしません（commit はすでに実行済みなので当然です）。公式のイベント別表でも PostToolUse は `Can block? = No` / `Shows stderr to Claude` とされています。止めずに Claude へ伝わるので、ここで欲しい動きと合っています

### JSON で伝える書き方

stderr じゃなくて stdout に JSON を出すやり方もあります。`hookSpecificOutput.additionalContext` は「エラー」じゃなくて「補足情報」として Claude のコンテキストに入るので、警告というより状況を共有したいときはこっちが向いてます。

```bash
# exit 0 のまま、JSON で Claude にコンテキストを渡す
msg="strip-claude-signature: the latest commit contains a Claude-Code authorship line. Amend it before pushing."
jq -nc --arg msg "$msg" \
  '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $msg}}'
exit 0
```

どっちを使うかは、「Claude にエラーとして扱わせたいか（exit 2）/ 情報として渡したいか（JSON）」で選べば大丈夫です。

## 6. 落とし穴とデバッグ

運用しているとたまに踏む落とし穴を 5 つ並べておきます。

<strong>hook が走っているかどうかわからない</strong>。exit 0 で終わった hook の stdout / stderr は debug log にしか出ず、transcript には現れません（`claude --debug` で見られます）。デバッグ中は一旦 `echo "hook fired: $0" >> /tmp/hook-debug.log` みたいにファイルに残しておくと、ちゃんと走っているかが分かります。

<strong>jq がない環境で壊れる</strong>。チームの CI や軽めのコンテナ環境だと、jq が入っていないことが意外とあります。`set -e` を付けていると hook 自体が exit 127 で落ちます。exit 2 以外の非ゼロでは tool は止まらないので、ガードが効かないまま進んじゃいます。jq が必要なことはドキュメントに書いておくのが安全です。

<strong>timeout を超える</strong>。`git log` や `grep -r` を hook で走らせると、大きいリポジトリだと timeout を超えて kill されます。hook は「十数 ms で返る」くらいを目安にして、重い処理は避けておきます。

<strong>`set -euo pipefail`</strong><strong> でうっかり落ちる</strong>。例えば `grep -q` がマッチなしのときに exit 1 を返し、`pipefail` と組み合わさると hook 自体が落ちます。「マッチなし」を期待する部分は `|| true` を付けるか、`grep -qE ... && handle` の形にして、思わぬところで落ちないようにします。

<strong>個人の shell 設定でコマンドが違う</strong>。`sed` の BSD / GNU 違い、`grep -P` サポートの有無など、メンバーごとの環境差で地味にハマることがあります。hook は「どこでも動く」を優先して、POSIX の範囲で書いておくのが安全です。

---

## Tips

- <strong>hook の中で重いコマンドを走らせない</strong>。`git log -1` や `git rev-parse` は OK 、`grep -r .` や `find /` は NG
- <strong>`stderr`</strong><strong> メッセージには hook 名を prefix</strong>して、Claude がどの hook からの警告かを誤認識しないようにする
- <strong>Claude に伝えたいなら、どちらのイベントでも exit 2</strong>。exit 1 はユーザー向けの警告で Claude には届かない。PreToolUse の exit 2 は tool を止め、PostToolUse の exit 2 は止めずに警告だけ渡す
- <strong>deny と hook は二重化する</strong>。permissions は高速だが `bash -c` の中に入ると拾えない、hook は何でも拾えるが重い。単純なパターンは permissions、中身の判定は hook に分ける
- <strong>`CLAUDE.md`</strong><strong> とセットで設計する</strong>。`CLAUDE.md` で LLM に意図を伝えて、それでも漏れた操作を hook で止める。両方揃ってやっと事故が防げます

## まとめ

- hook は stdin で JSON を受け取り、exit code と stderr で返す。これを押さえておくとデバッグが楽になる
- SessionStart は起動時に context を 1 行注入し、会話が長くなっても Claude がルールを忘れにくいようにするために使う
- PreToolUse(Read) で .env / secrets / .ssh を exit 2 で遮断、settings.json の deny と二重化する
- PreToolUse(Bash) では「コマンド + ターゲット」の AND 条件で path 付きにブロックし、permissions で拾えないシェルパターンをカバーする
- PostToolUse(Bash) で commit メッセージに署名が混ざったら exit 2 で Claude に警告を渡し、amend を促す（PostToolUse の exit 2 は tool を止めない）
- exit 2 は「Claude に伝える」、exit 1 は「ユーザーにだけ見せる」。止まるかどうかはイベント側（PreToolUse か PostToolUse か）で決まる

## 次回予告

次回（第 3 回）は <strong>拡張層 = subagents の設計</strong>の話をします。

- code-reviewer / security-reviewer / pipeline-debugger / test-writer のような用途特化 agent をどう切り分けるか
- frontmatter の `description` がメイン Claude の「いつ呼ぶか」判断をどう動かすか
- `tools` でツールを絞ると何が起きるか、`model: inherit` の使いどころ
- メインの context window を汚さない subagent 運用のコツ

## 参考リンク

- [Claude Code: Hooks](<https://code.claude.com/docs/en/hooks>)
- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
- [連載第 1 回: Claude Code Harness 入門](<https://kt-tech.blog/blogs/claude-code-harness-team-layout>)
