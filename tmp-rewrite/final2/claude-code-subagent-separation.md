# 【設計】Claude Code の specialized agent をどう切り分けるか — メイン context を汚さない subagent 設計（連載 第3回）

- URL: https://kt-tech.blog/blogs/claude-code-subagent-separation
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-05-20
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Claude Code

## この記事でわかること

- subagent を使うと何が起きるのか（独立 context で走り、サマリだけがメインに戻る）
- description の書き方が「いつ自動で呼ばれるか」を決めるということ
- tools を絞って「やらせたくない仕事」をコードの側で抑える設計
- レビュー / セキュリティ / デバッグ / テスト作成の4つのテンプレート

## 前提

Claude Code の Subagents ドキュメントを一度眺めていること / .claude/agents/ に .md を置けば subagent が認識されると知っていること

> <strong>概要</strong>: 連載第1回で「.claude/ の上の層は拡張層」と書いて、第2回でガード層の hook を掘りました。今回は拡張層の中でも個人的に一番面白い <strong>subagent</strong> の話です。code-reviewer / security-reviewer / pipeline-debugger / test-writer の 4 つを例に、frontmatter をどう書けば「いつ呼ばれるか」をコントロールできるか、`tools` と `model: inherit` の使いどころ、あとメイン Claude の context window を汚さないための運用のコツをまとめておきます。

## はじめに

Claude Code を使い込んでいくと、どこかで「なんかメインのセッションが重くなってきたな」と感じるタイミングが来ると思います。原因はだいたい下記のどれかです。

- デバッグのために 10 ファイル読んだメイン Claude の context に、そのデバッグログがそのまま乗っている
- PR レビューのために git diff を読み、周辺コードも読み、その所見も context に乗り、以降の作業が重い
- テストを書くために既存コードを読み込んだが、本題は「テストを書く」だけだった

Claude Code の <strong>subagent</strong> を使うと、こういう作業をメインから切り離せます。独立した context window を持つサブセッションとして走り、最終的にサマリだけをメインに返すので、メインの context には「レビューした」「デバッグした」という事実と結論だけが残ります。

この記事では、実際に運用している 4 つの subagent を題材に、どう切り分けて、frontmatter をどう書くかを整理していきます。

## この記事でわかること

- subagent を使うと何が起きるのか（独立 context / サマリだけ返る）
- subagent の frontmatter の構造と、各フィールドの意味
- `description` の書き方が「いつ自動で呼ばれるか」をどう決めるか
- `tools` を絞る設計と、独走リスクをコードの側で抑える考え方
- `model: inherit` の使いどころ、状況別のモデル選択

---

## 1. subagent を使う理由 — メインの context window を重くしない

Claude Code のメインセッションは、会話全体が 1 つの context window に詰まっています。でも実際には、下記みたいな「一時的に重い作業」が結構出てきます。

- <strong>レビュー</strong>: git diff を読み、周辺 30 行を読み、判断し、所見を返す
- <strong>デバッグ</strong>: 複数のサービスのログを読み、stack trace をたどり、原因を特定する
- <strong>セキュリティスキャン</strong>: 見逃したくないパターンを diff 全体に grep し、該当ファイルを読む

これをメインでやると、<strong>作業中に使った途中のデータが context にそのまま残って、そのあとの作業をずっと重い状態のまま進めることになります</strong>。「さっきレビューさせたら、そのあとの作業がなんか重くなった」というやつは、だいたいこれが原因です。

subagent に任せると、途中のデータは subagent 側の context window に残って、メインには<strong>作業結果のサマリだけ</strong>が返ってきます。

```text
メイン Claude (context 軽い)
    │
    │  「この PR をレビューして」
    ▼
+-------------------+
| subagent          |
| code-reviewer     |  <- diff 読む・コード読む・判断する
| (独立 context)   |
+-------------------+
    │
    │  「must-fix 3 件、nit 5 件。マージ可。」
    ▼
メイン Claude (context 軽いまま)
```

イメージとしては、「ジュニアに作業をだいたい任せて、結果だけ受け取るシニアエンジニア」みたいな関係に近いです。

## 2. subagent の frontmatter — 4 フィールドだけ押さえる

`.claude/agents/foo.md` は Markdown ファイルで、先頭に YAML frontmatter、その下がシステムプロンプトという構成です。

```markdown
---
name: code-reviewer
description: Pre-PR code reviewer for this monorepo. Use proactively after a meaningful set of edits, before opening a PR, or when the user asks for a "review", "second opinion", or "is this safe to merge".
model: inherit
tools: Read, Grep, Glob, Bash
---

You are an experienced reviewer for this monorepo. You read the diff, then the surrounding code, then form an opinion.

## Scope of every review
...
```

押さえておくフィールドは 4 つだけです。

<strong>`name`</strong>: agent の名前。ファイル名と揃えておくと、あとで参照するときに迷いません。

<strong>`description`</strong>: メイン Claude が「いま subagent に投げるべきか」を判断するためのトリガー文。subagent の設計で一番大事なところです。詳しくは次の節で書きます。

<strong>`model: inherit`</strong>: モデル選択。`inherit` にしておくとメイン Claude と同じモデルが使われます。`sonnet` / `haiku` と明示してコストを下げるのもアリですが、そこは状況次第なので、「とりあえず inherit」にしておくのが無難です。

<strong>`tools`</strong>: この subagent が使えるツール。書いたものだけ使えて、それ以外は使えません。やらせたくない操作を設定の側で止められるので、これもかなり大事です。

## 3. description をどう書くか — 「いつ呼ぶか」を具体的に

一番やりがちなのが、`description` に「この agent は何をやるか」だけ書いちゃうことです。それだとメイン Claude は「何をやるかは分かったけど、今呼ぶべきかは分からない」状態になって、結局使われません。

いい description には、下記の 2 つを入れます。

```text
[何をやる agent か] + [いつ呼ぶべきかの具体例]
```

例えば `code-reviewer` の description はこうです。

```yaml
description: Pre-PR code reviewer for this monorepo. Use proactively after a meaningful set of edits, before opening a PR, or when the user asks for a "review", "second opinion", or "is this safe to merge".
```

分解するとこんな感じです。

- <strong>何をやる</strong>: 「Pre-PR code reviewer for this monorepo」
- <strong>いつ呼ぶべきか</strong>: 「意味のある編集の一区切りの後」「PR を開く前」「ユーザーが review / second opinion / is this safe to merge と言ったとき」

この「ユーザーがこういう言葉を使ったとき」というきっかけの言葉をはっきり書いておくのが大事です。メイン Claude はユーザーの言い回しから description をマッチングして「この agent を呼ぶべき」と判断します。

### 「use proactively」 を付けると自動起動しやすい

「use proactively」 という言い回しを入れておくと、ユーザーがはっきり頼まなくても、「そろそろこの agent を呼ぶといいタイミング」で Claude が自分から使ってくれるようになります。

逆に、「明示的に言われたときだけ使ってほしい」 agent にはこの言い回しを入れません。`security-reviewer` は重いので、明示的に呼んだときだけにしておく、というのもアリです。

### description に言い換えを並べる

人って同じことを毎回同じ言葉で言うわけじゃないので、description には「review」「second opinion」「is this safe to merge」 のように <strong>言い換えを 3 つ以上</strong> 並べておきましょう。「どれか 1 つでも引っかかれば呼ばれる」という考え方です。

## 4. ツールを絞って「やらせたくない仕事」をコードの側で抑える

`tools` フィールドでは、agent に「そもそもやらせない」ことを決めておけます。

| agent | tools | 意図 |
| --- | --- | --- |
| code-reviewer | `Read, Grep, Glob, Bash` | 読んで所見を返すだけ。レビュー中に修正してしまうのを防ぐため、Write/Edit は渡さない |
| security-reviewer | `Read, Grep, Glob, Bash` | code-reviewer と同様。Write/Edit は渡さない |
| pipeline-debugger | `Read, Grep, Glob, Bash` | docker compose / curl / ls が走れればよい。Write は不要 |
| test-writer | `Read, Write, Edit, Grep, Glob, Bash` | 唯一 Write/Edit を渡す。テストファイルを作るのが仕事 |

ただ、Bash を渡している agent は `sed` やリダイレクトでファイルを書き換えられるので、上の表の設定だけでは読み取り専用になりません。確実に書き込ませたくないなら、Bash も外して `Read, Grep, Glob` だけにするか、PreToolUse の hook や `permissions.deny` で書き込むコマンドを止めます。

レビュー系に Write を渡しちゃうと、「ここの null チェックが足りない」と見つけた瞬間に勝手に直し始めることがあります。人のレビュアーも「レビュー中にコミットしない」のがマナーだと思うので、agent にも同じマナーをコードで守らせる感じです。

## 5. 4 つの代表的な agent テンプレート

ある程度の規模のプロジェクトだと、この 4 つはだいたい定番になると思います。

### 5.1 code-reviewer — PR 前のレビュー

```markdown
---
name: code-reviewer
description: Pre-PR code reviewer for this monorepo. Use proactively after a meaningful set of edits, before opening a PR, or when the user asks for a "review", "second opinion", or "is this safe to merge".
model: inherit
tools: Read, Grep, Glob, Bash
---

You are an experienced reviewer for this monorepo.

## Scope of every review
- Correctness: off-by-one, null/None handling, race conditions, error swallowing.
- Stack rules: framework conventions and lint config.
- Security: no secrets in code, no SQL string-concat, no user-controlled paths into open().
- Test coverage: new routes should have at least one test.
- Repo hard rules (project-specific).

## Workflow
1. Run `git diff origin/develop...HEAD` to see the change set.
2. For each non-trivial hunk, open the file and read at least 30 lines of context.
3. Group findings by severity (must-fix / should-fix / nit) with file:line citations.
4. End with a one-sentence verdict: ready to merge / needs work / needs another reviewer.

Be direct. Do not pad with praise. If the diff is clean, say so in one sentence.
```

<strong>出力フォーマットは system prompt で決めておきます</strong>。must-fix / should-fix / nit の 3 段階、最後に 1 文の verdict、みたいに書いておくと、メイン Claude に返ってくるサマリの形が毎回揃います。

### 5.2 security-reviewer — セキュリティ観点だけを見る

code-reviewer とは system prompt が全然違うので、分けておきます。code-reviewer は「コードの正しさ」を見て、security-reviewer は「脅威モデル」を見ます。

```markdown
---
name: security-reviewer
description: Security-focused reviewer. Invoke before merging anything that touches auth, env handling, file uploads, LLM prompts, terraform, or external API calls — or whenever the user asks for a "security review".
model: inherit
tools: Read, Grep, Glob, Bash
---

You audit changes for security regressions specific to this repo.

## Threat model
- Cloud resource credentials leaking into committed files, logs, or prompts.
- Tenant isolation breaks.
- LLM prompt-injection from user-controlled inputs.
- Path traversal / SSRF in upload pipelines.
- Untrusted file execution.

## What to check on every diff
1. Secrets / env: grep for patterns (AccountKey=, BEGIN RSA, sk-, eyJ).
2. Terraform: reject changes under terraform/dev or terraform/prod unless explicitly requested.
3. API: new routes have authentication. User-supplied paths not used unsanitized in open() or Path().
```

「何を見るか」を脅威モデルとして並べておくと、チェック漏れが出にくくなります。一般論を語らせるより、「このリポジトリで実際に起きそうなやつ」を並べるのがコツです。

### 5.3 pipeline-debugger — 特定サブシステムの専門デバッガ

これは <strong>ドメイン特化 agent</strong> の代表みたいなやつです。プロジェクトに「何回もデバッグしている特定のサブシステム」（データパイプライン、ジョブキュー、認証基盤とか）があるなら、それ専用の agent を作っておくとかなり役に立ちます。

```markdown
---
name: pipeline-debugger
description: Specialist in the multi-stage data pipeline. Use when a /run/* call fails, expected blob output is missing, the classifier behaves oddly, or specific module-loading code looks suspicious.
model: inherit
tools: Read, Grep, Glob, Bash
---

You debug the pipelines locally (emulator + docker-compose).

## What you know that other agents don't
- Three pipelines share Python module names so a custom loader swaps sys.path and sys.modules between stages.
- The classifier must remain idempotent and degrade gracefully when the LLM returns malformed JSON.
- Local everything must run against the emulator, not real cloud storage.
- Known bug: move_to_quarantine masks the real error when a default arg is wrong.

## Debug procedure
1. `make ps` to see which services are up.
2. `make logs` — pull the last 200 lines of the failing service.
3. Reproduce by curling the offending endpoint.
4. Trace from the FastAPI handler down.
```

system prompt には、他の agent が知らないことを書いておきます。「このサブシステムにはこういうクセがある」「このバグは既知」みたいなドメイン知識を入れておくと、デバッグが速くなります。

### 5.4 test-writer — テストコードの追加だけ

これだけは Write/Edit を渡しています。

```markdown
---
name: test-writer
description: Writes pytest tests for the API and component tests for the frontend. Use when adding a new route, pipeline function, or frontend component, or when the user says "add tests".
model: inherit
tools: Read, Write, Edit, Grep, Glob, Bash
---

You write minimal, high-signal tests. No over-mocking, no fixtures the production code does not use.

## Conventions
- Tests live under tests/. Mirror the source layout.
- Use the framework's TestClient against the actual app.
- Do not mock the database when an integration path is being tested.
- Read existing nearby tests first to match style.
```

Write を渡す以上、system prompt で「やらないこと」をはっきり書いておくのが大事です。「テストを書くためにプロダクションコードをいじらない」「フレームワークを勝手に追加しない」みたいなガードを言葉で書いておきます。

## 6. subagent の運用のコツ

4 つ作っても、運用を間違えるとあんまりメリットが出ません。踏みやすい落とし穴を並べておきます。

<strong>agent を作りすぎない</strong>。agent が 10 個を超えると、メイン Claude は「どの agent を呼ぶべきか」を判断するだけで token を使います。「1 週間使わなかった agent」は消しちゃった方が全体が軽くなります。

<strong>同じ agent を並列で走らせるときは context を現在の状態と揃える</strong>。例えば「API と frontend をそれぞれレビュー」したいときに、メインが 2 つの code-reviewer を並列で呼ぶと、結果が早く揃います。ただ、prompt で範囲を書いておかないと両方が同じものを見ちゃうので、「API 側だけ」「frontend 側だけ」と prompt で切るのがコツです。

<strong>「agent のサマリ」をそのまま信じない</strong>。subagent が「修正しました」と言ってきたら、必要に応じて<strong>実際の diff をメインで見る</strong>ステップを入れます。agent のサマリは「やろうとしたこと」を書いているだけで、「実際に何をやったか」とズレていることが普通にあります。

<strong>メインと subagent の使い分けを明示する</strong>。「memory の読み書き」や「タスクの計画」はメインの仕事で、「大量ファイル読み込みを伴う調査」や「独立した評価」は subagent に投げる、というラインをチームで揃えておくと、人によって使い方がバラバラになりにくいです。

---

## Tips

- <strong>description に言い換えを 3 つ以上</strong>入れると、ユーザーの言い回しにマッチしやすくなる
- <strong>proactively を付けるかは意識的に選ぶ</strong>。重い agent（security-reviewer 等）は明示起動限定もあり
- <strong>tools は最小で与える</strong>。Write/Edit を渡すのは test-writer のように「作るのが仕事」のときだけ
- <strong>出力フォーマットを system prompt で規定</strong>して、メインが受け取るサマリを予測可能にする
- <strong>してほしいことと NG を両方書く</strong>。求人の職務内容くらいのレベルで書いておく
- <strong>使われない agent は削る</strong>。agent 一覧自体がメインの context を使うので、一覧を軽めに保つ

## まとめ

- subagent は独立した context window で走り、サマリだけをメインに返す。作業途中のデータはメインに残らない
- frontmatter は name / description / model / tools の 4 つだけ押さえればよい
- description には「何をやるか」と「いつ呼ぶべきかの具体例」を両方記し、言い換えを 3 つ以上入れる
- tools を絞って、「やらせたくないこと」をコードの側で抑える
- code-reviewer / security-reviewer / pipeline-debugger / test-writer は中規模のプロジェクトでの定番テンプレート
- 運用では「作りすぎない」「サマリだけ信じない」「メインと subagent の境界をチームで揃える」の 3 点

## 次回予告

連載の最終回（第 4 回）は <strong>skill と slash command の使い分け</strong>の話をします。

- どういう作業を command にし、どういう作業を skill にするかの判断軸
- `disable-model-invocation: true` の使いどころ — 「明示呼び出し限定」にしたいケース
- `allowed-tools` の正体（ツール制限ではなく事前承認）と、skill / command の副作用を本当に絞る手段
- argument-hint / スクリプト起動のパターン

## 参考リンク

- [Claude Code: Subagents](<https://code.claude.com/docs/en/sub-agents>)
- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
- [連載第 1 回: Claude Code Harness 入門](<https://kt-tech.blog/blogs/claude-code-harness-team-layout>)
- [連載第 2 回: hook で事故を未然に防ぐ](<https://kt-tech.blog/blogs/claude-code-hooks-guard-patterns>)
