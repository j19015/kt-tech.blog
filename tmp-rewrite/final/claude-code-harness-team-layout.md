# 【設計】Claude Code Harness 入門 — チームで共有する .claude/ の3層構成（連載 第1回）

- URL: https://kt-tech.blog/blogs/claude-code-harness-team-layout
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-05-20
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Claude Code

## この記事でわかること

- 個人設定では足りず、.claude/ をチーム共有するべき理由
- 「土台（settings）→ ガード（hooks）→ 拡張（agents / commands / skills）」の3層で整理する考え方
- permissions の allow / deny / ask の使い分けと、最初に貼るべき deny の定番
- 個人 override（settings.local.json）とチーム共有の境界線

## 前提

Claude Code 1.0 以降 / リポジトリのルートに .claude/ を作って commit できる権限。公式ドキュメントの Settings / Hooks / Subagents / Skills を一度眺めていると読みやすいです

> <strong>概要</strong>: Claude Code をチームで入れると、「設定が人ごとにバラバラになる」「破壊的なコマンドをうっかり打たれる」「コミットに要らない署名が混ざる」みたいな問題が割と出てきます。そういうとき、`.claude/` をチームで共有するハーネスとして整えておくと一気に片付きます。この記事は、実際にとあるモノレポで運用している `.claude/` の構成を題材に、その全体像を書いていく連載の第1回です。

## はじめに

Claude Code を一人で使っているうちは、設定ファイルは `~/.claude/settings.json` だけで十分です。permissions を緩めて、好みのフックをちょっと足せば普通に動きます。

ただ、チームで使い始めると下記みたいな問題が出てきます。

- 「A さんの環境ではすぐ実行できたのに、B さんは毎回 permission の確認ダイアログが出る」
- 「Claude が `terraform/prod` を `terraform apply` しようとしてヒヤッとした」
- 「コミットメッセージに `Co-Authored-By: Claude` が紛れ込んでいて、本番ブランチに残ってしまった」
- 「`.env` をうっかり Read されて、シークレットが画面に出てしまった」

どれも Claude Code 本体の機能だけでは防ぎきれませんが、`.claude/` の設計次第で全部止められます。

この連載では、AI 系のプロダクトをいくつか抱えているモノレポで実際に運用している `.claude/` を題材に、<strong>チームで共有するハーネスをどう設計するか</strong>を 4 回に分けて整理していこうと思います。

---

## 1. なぜ「個人設定」では足りないのか

Claude Code には設定の階層があります。雑にまとめると下記の 3 段です。

- <strong>ユーザー設定</strong> `~/.claude/settings.json` — 個人ごと、全プロジェクト共通
- <strong>プロジェクト共有設定</strong> `<repo>/.claude/settings.json` — リポジトリにコミットされ、全員に適用される
- <strong>プロジェクトローカル設定</strong> `<repo>/.claude/settings.local.json` — gitignore 対象、個人 override

問題が起きやすいのは、「プロジェクト固有のルールをユーザー設定に書いちゃう」ケースです。例えば「このリポジトリの `terraform/dev` と `terraform/prod` には絶対 apply するな」というルールを個人の設定で回していると、次に入ってきたメンバーには伝わらないんですよね。

`CLAUDE.md`（リポジトリに置く指示書）に書けば、Claude Code はルールを読んで従ってはくれます。ただ、<strong>LLM 任せのガードはたまにすり抜けます</strong>。特に会話が長くなったときや、複数の agent を経由する操作だと結構危ないです。

なので、チームで運用するならこう分けるのがいいかなと思ってます。

- 意図はテキスト（`CLAUDE.md`）で LLM に伝える
- 必ず守らせたい決まりはコード（hooks / permissions）で機械的に止める
- 反復作業は slash command / skill にまとめる

このうち hooks / permissions と slash command / skill を置く場所が `.claude/` です。

## 2. .claude/ の 3 層構成

色々試して、最終的に落ち着いた構成はこんな感じです。

```text
.claude/
├── settings.json                # 土台：permissions・env・hooks・statusLine
├── settings.local.json.example  # 個人 override のテンプレ（実体は gitignore）
├── hooks/                       # ガード層：起動時 context、Pre/PostToolUse での介入
├── agents/                      # 拡張層：用途特化の subagent 定義
├── commands/                    # 拡張層：薄い slash command
└── skills/                      # 拡張層：多段手順を文脈ごと束ねる playbook
```

これを「<strong>土台 → ガード → 拡張</strong>」の 3 層で考えると、何をどこに書くかで迷うことがかなり減ります。

```text
┌─────────────────────────────────────────────────┐
│  拡張層: agents / commands / skills              │
│  「やりたいこと」を型として提供する               │
├─────────────────────────────────────────────────┤
│  ガード層: hooks                                 │
│  「やってはいけないこと」を機械的に止める          │
├─────────────────────────────────────────────────┤
│  土台: settings.json                             │
│  permissions / env / hook 配線 / status line     │
└─────────────────────────────────────────────────┘
```

下の2層でやってはいけないことを止めて、上の層でやりたいことをすぐ実行できるようにします。ガード層が薄いと、拡張層をいくら充実させてもチームには展開しづらいです。逆にガードだけガチガチで拡張が無いと、Claude Code を使う旨味があんまり出ません。

## 3. 土台 — settings.json で何を決めるか

まずは土台の `settings.json` からです。実際の運用だと、だいたい下記の 4 つを書いてます。

### 3.1 permissions（allow / deny / ask）

4 つの中では permissions の効果が一番大きいです。allow / deny / ask の 3 つに分かれていて、それぞれ役割が違います。

```json
{
  "permissions": {
    "allow": [
      "Bash(git:*)", "Bash(gh:*)", "Bash(make:*)",
      "Bash(poetry:*)", "Bash(python:*)", "Bash(pytest:*)",
      "Bash(docker compose:*)", "Bash(docker:*)",
      "Bash(ls:*)", "Bash(cat:*)", "Bash(grep:*)",
      "WebFetch", "WebSearch"
    ],
    "deny": [
      "Read(./.env)",
      "Read(./.env.*)",
      "Read(./**/.env)",
      "Read(./**/secrets/**)",
      "Bash(terraform apply:*)",
      "Bash(terraform destroy:*)",
      "Bash(rm -rf /*)",
      "Bash(git push --force:*)"
    ],
    "ask": [
      "Bash(git push:*)",
      "Bash(git reset --hard:*)",
      "Bash(docker volume rm:*)"
    ],
    "defaultMode": "default"
  }
}
```

> **注意**
>
> `defaultMode` に `"auto"` を指定する例を見かけますが、<strong>プロジェクト共有の </strong><strong>`.claude/settings.json`</strong><strong> では無視されます</strong>（ユーザー設定 `~/.claude/settings.json` 側でのみ有効）。リポジトリにコミットする側に書いてもチームには適用されないので、ここでは既定の `"default"` にしてあります。

<strong>allow は「確認を省略するリスト」</strong>だと思っておくのがコツです。`Bash(grep:*)` を allow しておくと、grep が走るたびに毎回ダイアログが出るのを抑えられます。逆に、副作用がある操作は allow には絶対入れないようにしてます。

deny には、定番のパターンを最初に並べておきます。`.env` / `secrets/` の Read、`terraform apply|destroy`、`rm -rf /` 系、`git push --force` の4つは、ほぼどのプロジェクトでも遮断しておいて損はないです。

ask には「だいたい OK だけど、念のため確認はしたい」操作を入れます。`git push` や `docker volume rm` などです。allow にするのは怖いけど deny にすると不便、みたいな操作の置き場所です。

### 3.2 env

環境変数も settings.json で持てます。シークレットは入れずに、プロジェクトを識別するための定数くらいにしておくのが安全です。

```json
{
  "env": {
    "CLAUDE_CODE_PROJECT": "my-monorepo"
  }
}
```

### 3.3 hooks

hooks は次の節で詳しく書きますが、設定としては「どのイベントで」「どのスクリプトを呼ぶか」を書いておくだけです。

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "$CLAUDE_PROJECT_DIR/.claude/hooks/session-start.sh", "timeout": 10 }] }],
    "PreToolUse": [
      { "matcher": "Read", "hooks": [{ "type": "command", "command": "$CLAUDE_PROJECT_DIR/.claude/hooks/secret-guard.sh", "timeout": 5 }] },
      { "matcher": "Bash", "hooks": [{ "type": "command", "command": "$CLAUDE_PROJECT_DIR/.claude/hooks/bash-guard.sh", "timeout": 5 }] }
    ],
    "PostToolUse": [
      { "matcher": "Bash", "hooks": [{ "type": "command", "command": "$CLAUDE_PROJECT_DIR/.claude/hooks/strip-claude-signature.sh", "timeout": 5 }] }
    ]
  }
}
```

`matcher` で「どの tool に対する hook か」を絞れます。上の例では、Read と Bash で別々のスクリプトを呼んでいます。

### 3.4 statusLine

CLI の下に出る 1 行のステータス表示です。ブランチ名や環境マーカーを出しておくと、「今 dev に向いた環境で作業してる」みたいなのを見落としにくくなります。地味に便利です。

```json
{
  "statusLine": {
    "type": "command",
    "command": "$CLAUDE_PROJECT_DIR/.claude/hooks/statusline.sh"
  }
}
```

### 3.5 個人 override は settings.local.json

チームで共有する settings.json は、みんなに共通する部分だけを書きます。個人ごとに変えたい設定（モデル指定、特殊な permission の追加など）は `settings.local.json` に置き、こちらは gitignore します。雛形だけ `settings.local.json.example` としてコミットしておけば、新しく入った人はそれをコピーして使えます。

```bash
cp .claude/settings.local.json.example .claude/settings.local.json
# 自分用の設定を編集
```

## 4. ガード層：hooks で事故を未然に防ぐ

hooks は `.claude/hooks/*.sh` に置くただの shell スクリプトです。標準入力で JSON を受け取って、終了コードと標準エラー出力で Claude Code に結果を返します。

運用してみて効果があったのは下記の 4 種類です。

- <strong>SessionStart</strong>: 起動時にブランチ・dirty 状態・ENV マーカーを 1 行で表示し、「いま自分が触っている環境」を視認できるようにする
- <strong>PreToolUse(Read)</strong>: `.env` や `secrets/` を Read しようとしたら exit 2 で止める（permissions の deny を二重化）
- <strong>PreToolUse(Bash)</strong>: `terraform apply` を `terraform/dev` `terraform/prod` に対して打ったら止める、`develop` / `main` への force push を止める、`rm -rf /` 系を止める
- <strong>PostToolUse(Bash)</strong>: `git commit` の後で `Co-Authored-By: Claude` 等の署名が混入していたら exit 2 で Claude に警告を渡し、amend を促す

<strong>Claude に伝えたいときは exit 2</strong> で終わらせます。exit 2 の stderr は Claude に渡り、`PreToolUse` ならそのうえで tool も中止されます。`PostToolUse` は tool 実行後なので中止はできませんが、stderr は同じく Claude に届きます。一方 exit 1 は止めない扱いで、stderr は transcript には出るんですがユーザーにしか見えなくて、Claude には渡りません。ここは結構ハマりどころです。

細かい実装と落とし穴は連載の第 2 回で書きます。ここでは、LLM への指示（`CLAUDE.md`）だけに頼らず、機械的に止められるところは止めておく、とだけ覚えておいてもらえれば大丈夫です。

## 5. 拡張層（その1）：agents で作業を別の context に分ける

`agents/` に置くのは <strong>subagent の定義</strong>です。エージェントごとに `.md` ファイルを作って、YAML frontmatter + 本文（システムプロンプト）で書きます。

```markdown
---
name: code-reviewer
description: Pre-PR code reviewer for this monorepo. Use proactively after a meaningful set of edits, before opening a PR, or when the user asks for a "review", "second opinion", or "is this safe to merge".
model: inherit
tools: Read, Grep, Glob, Bash
---

You are an experienced reviewer for this monorepo. You read the diff, then the surrounding code, then form an opinion.

## Scope of every review
- Correctness, stack-specific rules, security, test coverage
- Repo hard rules: no edits under terraform/dev/, no removed columns/tables/endpoints

## Workflow
1. Run `git diff origin/develop...HEAD` to see the change set.
2. For each non-trivial hunk, open the file and read at least 30 lines of context.
3. Group findings by severity (must-fix / should-fix / nit) with file:line citations.
4. End with a one-sentence verdict.
```

運用してみて大事だなと思ったのは下記の 3 つです。

<strong>`description`</strong> は、エージェントを起動するきっかけの文になります。メインの Claude は description を読んで「今 subagent に投げるべきか」を判断します。ここに「いつ呼ぶか」を具体的に書けば書くほど、ちゃんと自動で呼ばれるようになります。逆にここがふわっとしてると、せっかく定義しても全然呼ばれません。

<strong>`tools`</strong> では権限を絞ります。例えばコードレビュー専門の agent には Write/Edit を渡さず、うっかり修正されちゃうのを防ぎます。

最後は、<strong>メインの context を汚さない</strong>ことです。大量のファイルを読むレビューをメインのスレッドで走らせると、そのあとの作業の context window を圧迫します。subagent に投げて結果のサマリだけ受け取るようにすると、context が綺麗なままで済みます。

用途ごとに分けると、ある程度の規模のプロジェクトだと下記みたいな構成に落ち着くと思います。

- `code-reviewer` — PR 前のコードレビュー
- `security-reviewer` — 秘密情報・IAM・LLM プロンプトインジェクションなど security 観点
- `pipeline-debugger` — 特定サブシステム（例：データパイプライン）の専門デバッガ
- `test-writer` — テストコードの追加

それぞれの description と tools をどう設計するかは、第 3 回で掘っていきます。

## 6. 拡張層（その2）：commands と skills で反復作業をまとめる

最後の層は <strong>slash command</strong> と <strong>skill</strong> です。どっちも `.md` ファイル + frontmatter なんですが、役割が違います。

### 6.1 slash command — 薄いラッパー

`.claude/commands/lint.md` のような薄いラッパーです。`/lint` と打つと中身が実行されます。

```markdown
---
description: Run ruff lint + format check on the API package.
allowed-tools: Bash(make:*), Bash(poetry:*), Bash(ruff:*)
---

Run the project lint:

!`make lint`

If anything fails, summarize the diagnostics and propose specific fixes referencing file:line. Do not auto-format unless the user asks.
```

よく使うコマンドと軽い指示をまとめたショートカットです。`/fmt`, `/test-api`, `/up`, `/down`, `/seed` みたいな、開発フローに 1 行で乗るものは全部 command に寄せてます。

### 6.2 skill — 多段手順 + 文脈つき

一方 skill では、多段の手順と、それを踏むときの判断基準・落とし穴・コマンド群を 1 つの playbook としてまとめます。例えば「データパイプラインの A→B→C を通しでトレースするとき、どの順番でどのログを見て、何があったら次にどうするか」みたいなのを skill にします。

```markdown
---
name: pipeline-trace
description: Trace a Pipeline A→B→C run end-to-end against the local docker-compose stack. Use when a document upload does not produce expected output and you need to localise the failure to A, B, or C.
allowed-tools: Bash(make:*), Bash(docker:*), Bash(curl:*), Bash(jq:*), Read, Grep
---

# Pipeline trace

You will follow one document through the integrated pipelines container.

## Pre-flight
... 以下、手順とトラブルシュート表
```

<strong>`disable-model-invocation: true`</strong> も大事な属性です。これを付けると、モデルが自動で呼ぶことはなくなって、ユーザーが明示的に呼んだときだけ動きます。破壊的な操作が入る skill（例：ローカル DB と Blob の wipe &amp; re-seed）には必ず付けてます。

### 6.3 command と skill の境界線

だいたい下記の基準で分けてます。

- <strong>1 〜 2 行で済む / 副作用が小さい</strong> → command（例：`/lint`, `/fmt`）
- <strong>多段手順がある / 判断分岐がある / 落とし穴を覚えておきたい</strong> → skill（例：パイプライントレース、リリースノート生成）
- <strong>破壊的 / 明示呼び出し限定にしたい</strong> → skill + `disable-model-invocation: true`

この境界線の話は、連載の第 4 回で詳しく書きます。

---

## Tips

運用し始めてから役に立ったコツを並べておきます。

- <strong>deny は早めに広く貼る</strong>。「絶対やられたくないこと」を後回しにすると、まぁ必ず一回はやらかします
- <strong>hooks は短く、ブロック条件を明示する</strong>。長い hook はデバッグが大変なうえに、毎回走るので体感速度も落ちます
- <strong>subagent の </strong><strong>`description`</strong><strong> に「いつ呼ぶか」を必ず書く</strong>。これがメイン Claude の判断材料です
- <strong>command と skill を混ぜない</strong>。`/foo` を打ったときに「単発実行なのか playbook なのか」が予測できなくなると、チームに浸透しないです
- <strong>個人 override は </strong><strong>`settings.local.json.example`</strong><strong> を一緒にコミットしておく</strong>。無いと、新しく入った人が何を上書きしていいのか分かりません

## まとめ

- Claude Code をチーム運用するなら `.claude/` を「土台 → ガード → 拡張」の 3 層で設計するのが整理しやすい
- 土台は settings.json（permissions / env / hooks 配線 / status line）
- ガード層は hooks（Claude に伝えるときは exit 2、ユーザー向けの警告は exit 1）
- 拡張層は agents（別の context で動く専門の subagent） + commands（薄いラッパー） + skills（多段手順の playbook）
- LLM への指示（`CLAUDE.md`）はたまにすり抜けるので、機械的なガード（hooks / permissions）と二重にしておく

## 次回予告

次回（第 2 回）は <strong>ガード層 = hooks</strong> をがっつり掘っていきます。

- `bash-guard.sh` で破壊コマンドを未然に止める実装
- `secret-guard.sh` で `.env` Read を二重化する設計
- `strip-claude-signature.sh` で commit 痕跡を検知する PostToolUse の使い方
- `session-start.sh` で起動時に context を 1 行注入するパターン
- 「exit 2 で Claude に伝える / exit 1 はユーザーにしか見えない」契約の落とし穴

ハンズオン形式で進めていきます。

## 参考リンク

- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
- [Claude Code: Hooks](<https://code.claude.com/docs/en/hooks>)
- [Claude Code: Subagents](<https://code.claude.com/docs/en/sub-agents>)
- [Claude Code: Skills](<https://code.claude.com/docs/en/skills>)
- [Claude Code: Memory](<https://code.claude.com/docs/en/memory>)
