# 【設計】Claude Code の skill と slash command の境界線 — 反復作業をどちらに寄せるか（連載 第4回）

- URL: https://kt-tech.blog/blogs/claude-code-skill-vs-command
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-05-20
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Claude Code

## この記事でわかること

- command と skill は同じ Markdown + frontmatter なのに、何をどちらに書くべきかは曖昧なままになりがちです。実運用している 9 つの command と 4 つの skill を題材に、手順の段数・リソース同梱の要否・破壊性という 3 つの判断軸で境界線を引きます。あわせて allowed-tools の正体（ツール制限ではなく、そのターン限りの事前承認）と、本当に制限したいときの disallowed-tools / permissions.deny / subagent の tools の使い分けを整理します。連載最終回。

## 前提

Claude Code の Skills ドキュメントを一度眺めていること。連載第1回で扱った「.claude/ を土台・ガード・拡張の3層で見る」という前提を共有していると読みやすいですが、本記事単体でも読めます。

> <strong>概要</strong>: 連載の最終回です。拡張層の残り 2 つ、「slash command」と「skill」の話をします。この 2 つは似て見えるんですが、ちゃんと分けておかないと「/foo と打ったときに何が起きるか分からない .claude/」ができあがります。今回は「どっちに寄せるか」の判断基準、disable-model-invocation の使いどころ、allowed-tools が実際には何をするのか（と、何をしないのか）までまとめておきます。

> **メモ**
>
> <strong>2026 年 8 月時点の補足</strong>: custom commands は skills に統合されて、今はどっちも同じ frontmatter が書けます。なのでこの記事の区別は、運用するときの考え方として読んでもらえればと思います。

## はじめに

Claude Code の拡張層は下記の 3 つです。

- <strong>agents/</strong> — 独立 context を持つ subagent（連載第 3 回）
- <strong>commands/</strong> — slash command。`/lint` のようにショートカットとして実行される
- <strong>skills/</strong> — 多段手順 + 文脈を束ねた playbook

このうち commands / skills は、両方とも `.md` ファイル + frontmatter で書きます。見た目が似ているぶん、使い始めると <strong>「これって command にした方がいいのか、skill にした方がいいのか」</strong> で毎回迷うんですよね。そこを適当に決めていると、チームの人が `/foo` を打ったときに「今何が起きるのか」が分からなくなります。

この記事では、実際に運用している 9 つの command と 4 つの skill を題材に、<strong>どこで線を引くかと運用のコツ</strong>を整理していきます。

> Skills そのものの入門は別記事 [Claude Code Skills 入門](<https://kt-tech.blog/blogs/claude-code-skills-guide>) で書いているので、この記事は「command と skill の使い分け」だけに絞ります。

---

## 1. command と skill は何が違うか

まずは見た目じゃなくて、「<strong>どうやって起動するか</strong>」で比べてみます。

|  | slash command | skill |
| --- | --- | --- |
| 起動方法 | ユーザーが `/foo` と打つ — 明示 | 明示もしくはモデルが description を見て自動起動 |
| よくある使い方 | 「1 つのコマンド + 軽い指示」 | 「多段手順 + 判断ロジック」 |
| ファイル構造 | `.claude/commands/foo.md` 1 ファイル | `.claude/skills/foo/SKILL.md` と追加リソース |
| 代表例 | `/lint` 、`/fmt` 、`/test-api` | pipeline-trace 、release-notes 、azurite-reset |
| `!` プレフィックス | 使うとその行がシェルとして実行 | 同じように使える |
| モデル自動呼び出し | なし（ユーザー明示のみ） | 有り（`disable-model-invocation: true` で off） |

一番大事な違いは最後の 1 行です。<strong>skill は description にマッチすればモデルが勝手に起動できる</strong>ので、そこは subagent に似ています。一方 command は、「ユーザーが自分で叩く」以外に起動する方法がありません。

この違いが、あとで書く「どっちに寄せるか」の判断にそのまま繋がってきます。

## 2. command のやること — 薄いラッパーに留める

中規模のプロジェクトで実際に使っている command はこんな感じです。

| コマンド | 中身の要点 |
| --- | --- |
| `/lint` | `make lint` を走らせて、失敗なら `file:line` を拾って修正提案 |
| `/fmt` | `make fmt` と `git diff --stat` |
| `/test-api` | `cd … && poetry run pytest -x $ARGUMENTS` |
| `/db-migrate` | `alembic revision --autogenerate -m "$ARGUMENTS"` |
| `/up` `/down` | `make up` / `make down` |
| `/seed` | `make seed`、失敗時は README へ誘導 |
| `/pr-summary` | `git diff --stat` と `git log` を拾って PR 本文を作る |
| `/verify-no-prod-touch` | live env ディレクトリと destructive Alembic op を grep |

どれも「<strong>よく使うシェルコマンド + 軽い指示</strong>」のショートカットでしかないのがポイントです。中身はせいぜい 5 〜 15 行で、何段もある判断ロジックは入れません。逆に、手順が何段もあったり分岐があったりする重いものは skill 側に寄せてます。

### command のテンプレート

例として `/lint` だとこんな中身です。

```markdown
---
description: Run ruff lint + format check on the API package.
allowed-tools: Bash(make:*), Bash(poetry:*), Bash(ruff:*)
---

Run the project lint:

!`make lint`

If anything fails, summarize the diagnostics and propose specific fixes referencing file:line. Do not auto-format unless the user asks.
```

frontmatter はたった 2 フィールドで、本文は 1 コマンド + ちょっとした指示だけです。command はこのくらいの重さがちょうどいいと思ってます。

### ! プレフィックスの動き

本文中でバックティック付きの  !`...`  と書くと、その行がシェルとして実行されて、出力がその位置に差し込まれます。`/pr-summary` みたいに 3 つ並べれば、実行結果をモデルの手元に揃えた状態で、その周りに指示を書けます。

```markdown
Gather the change set:

- Diff stat: !`git diff --stat origin/develop...HEAD`
- File list: !`git diff --name-only origin/develop...HEAD`
- Commit log: !`git log origin/develop..HEAD --oneline`

Produce:

1. **Title** — under 70 chars, conventional-commit style.
2. **Summary** — 1-3 bullets describing *what* and *why*.
```

このパターンは「<strong>その場で使うコンテキストを手元に揃えておいて、モデルの生成はその上でやらせる</strong>」という作りです。command の使い方の中でも、これは特に効きます。

### argument-hint と &#36;ARGUMENTS

`argument-hint` を frontmatter に書くと、UI で `/foo ` を打ったときに、次に何を渡せばいいかをヒントとして出してくれます。本文側で `$ARGUMENTS` と書けば、ユーザーが渡した文字列に置き換わります。

```markdown
---
description: Run the FastAPI test suite via poetry.
argument-hint: "[pytest-args]"
allowed-tools: Bash(poetry:*), Bash(pytest:*)
---

Run the API test suite (pass-through args: $ARGUMENTS):

!`cd path/to/api && poetry run pytest -x $ARGUMENTS`
```

`/test-api tests/test_foo.py::test_bar` みたいに、pytest にそのまま引数を渡せるようになります。地味に便利です。

## 3. skill のやること — 多段手順と判断ロジックを束ねる

同じプロジェクトの skill を見ると、command とは明らかに重さが違います。

| skill | 何をやるか |
| --- | --- |
| `pipeline-trace` | 1 つのドキュメントを multi-stage pipeline に流して、どこで詰まったかを切り分ける |
| `release-notes` | git log をカテゴリごとにグループして changelog を作る |
| `customer-slide-narrative` | スライドの PDF + git diff から事実ベースの補足文と図解プロンプトを生成する |
| `azurite-reset` | ローカル DB とストレージエミュレータの状態を破壊して seed し直す（破壊的） |

どれも 1 コマンドじゃ済まなくて、「この順番でこれを見て、何かあったら次はこうする」みたいなロジックが中に入ってます。

### skill のテンプレート

例として `pipeline-trace` の `SKILL.md` はこんな骨組みです。

```markdown
---
name: pipeline-trace
description: Trace a multi-stage pipeline run end-to-end against the local docker-compose stack. Use when a document upload does not produce expected output and you need to localise the failure to a specific stage.
allowed-tools: Bash(make:*), Bash(docker:*), Bash(docker compose:*), Bash(curl:*), Bash(jq:*), Read, Grep
---

# Pipeline trace

You will follow one document through the integrated pipelines container.

## Pre-flight
Confirm the stack is up with `make ps`.
If any service is down, run `make up` and wait for healthy.

## Step 1 — stage 1 (ingest)
- List blobs in the input container.
- Trigger the endpoint with curl.
- Check the output container for the expected artifact.
- If missing, look at logs for the ingest service.

## Step 2 — stage 2 (transform)
... 以下同様に手順を並べる。

## Troubleshooting
- If the classifier returns empty tags, the LLM prompt is fine; check the upload metadata.
- If a blob is in quarantine, check the move_to_quarantine call site.
```

形式は command と同じ Markdown + frontmatter なんですが、<strong>中身は「人に渡すトラブルシュート手順」みたいなノリ</strong>で書きます。「こうなったらこうする」「これが見えたらこっち」という分岐をはっきり書いておくのがポイントです。

### skill はディレクトリを持てる

skill は `.claude/skills/foo/SKILL.md` に置きます。なので `foo/` というディレクトリごと持てて、補助スクリプト・テンプレート・参考資料も一緒に入れておけます。`release-notes` に changelog テンプレートを同梱したり、`customer-slide-narrative` にスライドテンプレを同梱したり、ということもできます。これは command ではできないです。

## 4. 「どちらに寄せるか」の 3 つの判断軸

ここからが本題です。迷ったら、下記の 3 つを順番に見ていけばだいたい決まると思います。

### 軸 1: 手順は何段か

- <strong>1 〜 2 コマンドで済む</strong> → command
- <strong>3 段以上、判断分岐がある</strong> → skill

`make lint` は 1 コマンドで終わって、分岐も「出た警告をどう説明するか」くらいなので command です。一方 pipeline のトレースは「ステージ 1 の出力がある/ない」「ステージ 2 は実行されたか」と分岐が何段もあるので skill にしてます。

### 軸 2: リソースを同梱したいか

- <strong>本文だけで足りる</strong> → command
- <strong>テンプレート、サンプル、補助スクリプトが要る</strong> → skill

skill はディレクトリを持てるので、`SKILL.md` 以外のファイルも一緒に読ませたり、補助スクリプトを同梱したりできます。逆に、手順が何段かあっても本文だけで足りるなら command でも全然大丈夫です。

### 軸 3: 破壊的か / 明示呼び出し限定にしたいか

- <strong>破壊的、モデルが勝手に走らせると困る</strong> → skill + `disable-model-invocation: true`
- <strong>それ以外</strong> → command または通常の skill

3 つ目が一番シビアなので、次の節で詳しく書きます。

## 5. disable-model-invocation: true を使うべきケース

skill の frontmatter にこの 1 行を足すと、<strong>モデルはこの skill を自動で起動できなくなり、ユーザーが明示で呼んだときだけ動く</strong>ようになります。

```yaml
---
name: azurite-reset
description: Wipe local DB rows and Azurite blobs, then re-seed. Destructive — only invoke when the user explicitly asks.
allowed-tools: Bash(make:*), Bash(docker:*), Bash(docker compose:*)
disable-model-invocation: true
---
```

これを付けておきたいのは、だいたい下記の 3 パターンです。

<strong>破壊的な作業</strong>。ローカル DB と Blob の wipe、`git reset --hard`、Docker volume の削除など。「モデルが『それっぽい記述を見つけて』勝手に呼んだ」みたいな事故を起こさないために、このフェイルセーフを付けておきます。

<strong>人間レビューを必須にしたい作業</strong>。出力をそのまま外部に出すものや、コストがかかる作業。「うっかり走っちゃう」と本当に困るものは、明示的に呼んだときだけにして、間に人の判断を挟みます。

<strong>狭いドメインに限定したい作業</strong>。例えば「特定のお客さん向けの資料作成」みたいなものは、たまたま似た話をしただけで勝手に走られると困るので、これも明示的に呼んだときだけにしてます。

逆に `pipeline-trace` や `release-notes` は「モデルが便利だと思ったら勝手に使ってくれて OK」なので、disable-model-invocation は付けていません。

## 6. allowed-tools は「制限」ではなく「事前承認」

ここは正直、自分が長いこと勘違いしていたところなので、はっきり書いておきます。frontmatter の `allowed-tools` は、<strong>使えるツールを制限するものではありません</strong>。列挙したツールに対して、<strong>そのターンのあいだ承認プロンプトなしで使える権限を与える</strong>だけです。公式ドキュメントにはこう書いてあります。

> The `allowed-tools` field grants permission for the listed tools during the turn that invokes the skill, so Claude can use them without prompting you for approval. The grant clears when you send your next message... <strong>It does not restrict which tools are available: every tool remains callable, and your permission settings still govern tools that are not listed.</strong>

```yaml
allowed-tools: Bash(make:*), Bash(poetry:*), Bash(ruff:*)
```

この例が意味するのは「make / poetry / ruff は確認なしで走らせてよい」であって、「それ以外の Bash は禁止」ではありません。`/lint` の実行中に Claude が `git status` を見ようとしたら、<strong>拒否されるのではなく、通常の permissions に従って（必要なら承認プロンプトを出して）実行されます</strong>。なので、`allowed-tools` だけでは脱線は防げないです。あと、与えた権限は<strong>次のメッセージを送った時点で消える</strong>というのも覚えておくといいと思います。

使い道は、下記の 2 つかなと思います。

<strong>承認プロンプトを減らすために書く</strong>。決まった作業のたびに「make lint を実行してよいですか」と聞かれるのを止めるのが本来の目的です。逆に言うと、<strong>雑に広く書いちゃダメ</strong>です。`Bash` みたいにツール名だけを書くと、その command / skill を叩いたときは、どんなシェルコマンドでも確認なしで走る状態になっちゃいます。プロジェクトの `.claude/skills/` に置いた skill はそのリポジトリを信頼した時点で有効になるので、<strong>人が書いた skill の allowed-tools は、ちゃんと読んでから信頼してください</strong>。

<strong>人間へのドキュメントとしても効く</strong>。allowed-tools を見れば「この command が使う想定のコマンドはこれだけ」が分かります。人が書いた command を読むときに、中身の見当が一気につくんですよね。<strong>あくまで宣言であって強制ではない</strong>、というのだけチームで共有しておけば普通に役に立ちます。

### 本当に「使わせない」を実現する手段

副作用を本当に絞りたいときは、下記を使います。

| 手段 | 効き方 | スコープ |
| --- | --- | --- |
| `allowed-tools` | 列挙したツールを<strong>事前承認</strong>する。制限はしない | 呼び出したターンのみ |
| `disallowed-tools`（skill の frontmatter） | 列挙したツールを Claude の利用可能プールから<strong>取り除く</strong> | その skill が有効な間（次のメッセージで解除） |
| `permissions.deny`（settings.json） | <strong>使用を禁止</strong>する。ツール名を裸で書くと Claude の context からツールごと消える | セッション全体 |
| subagent の `tools:`（`.claude/agents/*.md`） | <strong>本物の allowlist</strong>。列挙外は使えない | その subagent の実行中 |

`pipeline-trace` のような読み取り中心の skill で「間違っても書き込ませない」を担保したいなら `allowed-tools` ではなく `disallowed-tools` を、リポジトリ全体で禁止したいなら `permissions.deny` を使います。skill 側でできるもう 1 つの安全策は、前節の `disable-model-invocation: true` で「勝手に起動されない」ようにすることです。

## 7. 「/foo を叩くと何が起きるか」を予測可能にする

最後に、command / skill をチームで長く運用していくために、1 つだけ大事にしていることを書いておきます。

<strong>「/foo を叩いたら何が起きるか」が予測できる状態を保つ</strong>。

- command は「そのシェルコマンド + 軽い助言」だけ、という予測を保つ
- skill は「この `SKILL.md` を読み、その手順に従う」という予測を保つ
- 両者を混ぜない — command の中で「状況に応じて 5 段適応」は書かない、skill の中で「1 行だけ」にはしない

ここが崩れると、チームの人は `/` を叩かなくなります。.claude/ の拡張層が誰も触らない飾りになるか、毎日使われるツールになるかは、この「何が起きるか分かる」をどこまで守れるかにかかってると思います。

---

## Tips

- <strong>「迷ったら command」をデフォルトに</strong>しない。多段手順を command に詰め込むと、何が起きるか予測しづらいショートカットになる
- <strong>`!`</strong><strong> プレフィックスは command の最大の武器</strong>。シェル出力をその位置に挬らめるので、「diff を見てコメントしろ」という仕事と相性がよい
- <strong>disable-model-invocation は選ぶべきときに選ぶ</strong>。付けすぎると skill の価値が下がるし、付けなさすぎると事故につながる
- <strong>allowed-tools は事前承認であって制限ではない</strong>。「とりあえず Bash フル許可」と書くと、その command を叩いたときだけ無確認で何でも走る状態になる。制限したいなら `disallowed-tools` か `permissions.deny`、subagent の `tools:`
- <strong>skill はディレクトリを持てることを生かす</strong>。テンプレートやサンプルを同梱して「これに沿って説明して」と言えると、skill の価値が一段上がる

## まとめ

- command は「1 コマンド + 軽い指示」のショートカット、skill は「多段手順 + 判断ロジック」の playbook
- 迷ったら 3 つの軸で見る: 手順の段数 / リソース同梱の必要性 / 破壊的か
- 破壊的・明示呼び出し限定にしたい skill には `disable-model-invocation: true` を付ける
- `allowed-tools` は<strong>事前承認</strong>であって制限ではない。副作用を本当に絞りたいなら `disallowed-tools` か `permissions.deny`、subagent の `tools:`
- 「/foo を叩いたら何が起きるか」の予測可能性を守ることが長期運用の鍵

## 連載を振り返って

全 4 回で書いたことを、ざっくりまとめるとこんな感じです。

- [第 1 回: Claude Code Harness 入門](<https://kt-tech.blog/blogs/claude-code-harness-team-layout>) — .claude/ を「土台・ガード・拡張」の 3 層で設計する
- [第 2 回: hook で事故を未然に防ぐ](<https://kt-tech.blog/blogs/claude-code-hooks-guard-patterns>) — ガード層は exit 2 で Claude に伝える（PreToolUse なら tool も止まる）
- [第 3 回: subagent 設計](<https://kt-tech.blog/blogs/claude-code-subagent-separation>) — 独立 context window でスクラッチスペースを切り離す
- 第 4 回（本記事）— command / skill を「予測可能性」で棲み分ける

Claude Code のハーネスづくりって、要は「個人の便利ツール」を「チームの標準装備」にしていく作業なのかなと思ってます。事故は下の層で止めて、作業は上の層で型にして、その間を人の判断と LLM の柔軟さで埋めていく、みたいな考え方が連載を通して伝わっていたら嬉しいです。ここまで読んでいただきありがとうございました！

## 参考リンク

- [Claude Code: Skills](<https://code.claude.com/docs/en/skills>)
- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
- [Claude Code Skills 入門 （別記事）](<https://kt-tech.blog/blogs/claude-code-skills-guide>)
