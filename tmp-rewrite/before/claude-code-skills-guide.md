# 【完全ガイド】Claude Code Skills 入門 - カスタムスキルの作り方

- URL: https://kt-tech.blog/blogs/claude-code-skills-guide
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-28
- カテゴリ: 学習メモ
- タグ: Claude Code

## この記事でわかること

- Skills が何で、どこに置くとどう読まれるのか（パーソナル・プロジェクト・エンタープライズ・プラグイン・サブディレクトリの置き場所と優先順位）
- SKILL.md の frontmatter の各フィールドが実際に何をするのか（全項目が任意で、paths・model・hooks の使いどころも）
- allowed-tools は「制限」ではなく「事前承認」であるということと、本当に制限する手段
- コミットメッセージ生成 Skill を例にした作成手順

## 前提

Claude Code がインストール済みで、基本的なコマンドライン操作と Markdown がわかれば十分です。

> **ポイント**
>
> Claude Code の Skills 機能を使って、自分のワークフローを自動化する方法をまとめました。
> Skills ってそもそも何なのかから、実際にカスタムスキルを作るところまで順番に書いていきます。

## はじめに

Claude Code を使っていると、「毎回同じような指示を出すのが面倒...」「チームで同じワークフローを使いたい」みたいに思うことってありませんか？

そういうときに便利なのが <strong>`Skills`</strong> 機能です。Skills を使うと、Markdown ファイルを置くだけで Claude Code の動きをカスタマイズできます。

---

## Claude Code Skills とは

Skills は、ざっくり言うと Claude Code に渡す「指示書」です。Markdown ファイルで、特定のタスクのやり方を Claude に教えておけます。

### Skills の特徴

1. <strong>自動発見</strong> - Claude が勝手に合いそうな Skill を見つけて使ってくれる
1. <strong>チーム共有</strong> - プロジェクトに置いておけばチーム全員が使える
1. <strong>承認の前倒し</strong> - よく使うツールを先に許可して、確認プロンプトを減らせる
1. <strong>複数ファイル対応</strong> - 複雑なワークフローは複数ファイルに分けられる

### Skills vs スラッシュコマンド

> **ポイント**
>
> <strong>2026 年 8 月時点の補足</strong>: custom commands は skills に統合されました。`.claude/commands/deploy.md` と `.claude/skills/deploy/SKILL.md` はどちらも `/deploy` を作り、同じように動きます（既存の `.claude/commands/` はそのまま使えます）。下記の比較は、<strong>どっちの形式で書くか選ぶときの目安</strong>くらいに思っておいてください。

| <strong>項目</strong> | <strong>Skills</strong> | <strong>スラッシュコマンド</strong> |
| --- | --- | --- |
| 発見方法 | 自動 | 手動（/コマンド） |
| 複雑さ | 複数ファイル対応 | 単一ファイル |
| 用途 | 複雑なワークフロー | シンプルなプロンプト |

---

## Skills のディレクトリ構成

Skills は置き場所によっていくつか種類があります。主なのは下記の5つです。

### 1. パーソナル Skills

```bash
~/.claude/skills/
└── my-skill/
    └── SKILL.md
```

自分専用の Skill です。どのプロジェクトでも使えます。

### 2. プロジェクト Skills

```bash
.claude/skills/
└── team-skill/
    └── SKILL.md
```

プロジェクトのリポジトリに置くやつです。チームメンバー全員が使えます。

### 3. エンタープライズ Skills

組織が配る Skill です。全ユーザーに効いて、<strong>上書きされません</strong>。

### 4. プラグイン Skills

プラグインが持ち込む Skill です。`プラグイン名:skill名` という名前空間に入るので、他と名前がかぶりません。

### 5. サブディレクトリの Skills

```bash
packages/frontend/.claude/skills/
└── frontend-skill/
    └── SKILL.md
```

モノレポでパッケージごとに Skill を分けたいときに使えます。`packages/frontend/` の中で Claude Code を起動すれば、最初から読み込まれます。リポジトリのルートで起動した場合は、起動した時点では読み込まれません。Claude がそのディレクトリのファイルを読むか編集した時点で読み込まれて、そこからはセッションの間ずっと使えます。

ちなみに `packages/frontend/` で起動しても、ルートの `.claude/skills/` は親ディレクトリをたどって読まれます。同じ名前の Skill がルートにもある場合は、`/deploy` でルート側が動き、`/packages/frontend:deploy` のようにパスを付けるとサブディレクトリ側が動きます。

ほかにも、`--add-dir` で足したディレクトリの `.claude/skills/` や、`claude.ai` のアカウントで有効にした Skill も読み込まれます。

> **注意**
>
> <strong>同じ名前の Skill があるときの優先順位は、エンタープライズ &gt; パーソナル &gt; プロジェクト</strong> です。プロジェクト側が強そうに見えるんですが逆なので、チームで同じ名前を使っていると「自分の手元だけ動きが違う...」ということになります（地味にハマりそう）。

---

## SKILL.md の書き方

すべての Skill に必要なのは `SKILL.md` ファイルです。フロントマター（YAML）と本文（Markdown）でできています。

### 基本構造

```yaml
---
name: my-skill
description: このSkillの説明。いつ使うかを書く（Claudeが自動で使うかの判断材料）
allowed-tools: Read Grep
---

# Skill のタイトル

## 使用ルール

1. 最初にこれをする
2. 次にこれをする
3. 最後にこれをする
```

### フロントマターの項目

| <strong>フィールド</strong> | <strong>必須</strong> | <strong>説明</strong> |
| --- | --- | --- |
| name | - | `/` メニューに出る名前。省略するとディレクトリ名になる |
| description | 推奨 | 何をする Skill で、いつ使うか（自動で使うかの判断材料）。省略すると本文の最初の行が使われる |
| `when_to_use` | - | 使う場面の補足。呼び出しのきっかけになる言い回しや依頼の例を書く |
| `argument-hint` | - | 補完のときに出す引数のヒント（例: `[issue-number]`） |
| `arguments` | - | 名前付きの引数。本文の `$name` に順番に入る |
| `allowed-tools` | - | <strong>確認なしで使ってよいツール</strong>（制限ではなく事前承認） |
| `disallowed-tools` | - | <strong>使わせないツール</strong>。利用可能プールから取り除く |
| `disable-model-invocation` | - | true で Claude の自動起動を禁止（明示呼び出し限定） |
| `user-invocable` | - | false で `/` メニューから隠す |
| `model` | - | `/name` で呼んだターンに使うモデル。`inherit` で今のモデルのまま |
| `effort` | - | そのターンの残りの effort（`low` から `max`） |
| `context` | - | `fork` で subagent の別 context で実行 |
| `agent` | - | `context: fork` のときに使うサブエージェントの種類 |
| `hooks` | - | この Skill を呼んだあとだけ効く hooks |
| `paths` | - | この Skill を有効にするファイルの glob パターン |

> **メモ**
>
> <strong>frontmatter の項目は全部任意です。</strong>この記事では前に name と description を「必須」と書いていましたが、公式ドキュメントでは必須の項目はなく、description だけが「推奨」という扱いでした（2026年12月に訂正）。name を省くとディレクトリ名、description を省くと本文の最初の空でない行が使われます。とはいえ description がないと Claude が自動で使うかを判断しにくいので、実質書いておいたほうがいいと思います。
>
> あと、フィールド名を打ち間違えてもエラーは出ず、黙って無視されます。効いていないなと思ったら、まず綴りを見るのがおすすめです。

> **重要**
>
> <strong>`allowed-tools`</strong><strong> は「制限」ではありません。</strong>ここは自分も長いこと勘違いしていたところなので、はっきり書いておきます。このフィールドは、書いたツールに<strong>そのターンの間だけ承認プロンプトなしで使える権限を渡す</strong>だけで、書いていないツールを禁止するわけではないです（普通の permissions に従って使えます）。しかもその権限は<strong>次のメッセージを送った時点で切れます</strong>。
>
> ちゃんと「使わせない」ようにしたいなら `disallowed-tools`、リポジトリ全体で禁止したいなら `settings.json` の `permissions.deny` を使いましょう。

---

## paths・model・hooks の使いどころ

表だけだとイメージしにくい3つを、もう少し補足しておきます。

### paths: 特定のファイルを触るときだけ有効にする

```yaml
---
description: API ハンドラを書くときの決まり
paths:
  - "src/api/**/*.ts"
---
```

`paths` には、この Skill を有効にするファイルの glob パターンを書きます。Claude が読む・編集する・書くファイルがパターンに合ったときに有効になる項目です。書き方は path-specific rules と同じで、Claude Code を起動したディレクトリからの相対パスで書きます。カンマ区切りの1行でも、YAML のリストでもOKです。

効かないときは、パターンが起動したディレクトリからの相対パスになっているかを確かめてください。サブエージェントがファイルを触るときや Git リポジトリの外では、Claude のカレントディレクトリが基準になります。

### model: 自分で呼んだときのモデルを変える

```yaml
---
name: deep-review
description: 変更全体を丁寧にレビューする
model: opus
---
```

`model` は、`/deep-review` のように自分で呼んだターンだけ使うモデルです。Claude が自分の判断でこの Skill を使ったときは、セッションのモデルのまま変わりません。ここは勘違いしやすいので注意です。`context: fork` と組み合わせた場合は、分けたサブエージェントのモデルになります。

### hooks: Skill を呼んだあとだけ hooks を足す

```yaml
---
name: secure-operations
description: セキュリティチェックをはさんで操作する
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: '"${CLAUDE_PROJECT_DIR}"/scripts/security-check.sh'
---
```

書き方は settings.json の hooks と同じです。この hooks は Skill を呼ぶまでは動かず、`/clear` や `/resume` で会話を離れると外れます。1回だけ動けばいいものは `once: true` を付けると、最初に成功したあとに外れます。

組織によっては、管理者が hooks をプラグインと管理設定だけに絞っていることがあります。その場合、自分で書いた Skill の hooks は動きません。動かないときは `/hooks` で一覧に出ているかを見てみてください。

---

## 実践: コミットメッセージ生成 Skill を作る

実際に Skill を作ってみます。例として、git の差分からコミットメッセージを作ってくれる Skill にしました。

### Step 1: ディレクトリ作成

```bash
mkdir -p ~/.claude/skills/commit-helper
```

### Step 2: SKILL.md 作成

```yaml
---
name: commit-helper
description: git の差分からコミットメッセージを作ります
when_to_use: 「コミットメッセージを作って」「commit message」と言われたとき
allowed-tools: Bash(git diff *) Bash(git log *) Read
---

# コミットメッセージ生成

## 手順

1. `git diff --staged` でステージされた変更を確認
2. 変更内容を分析
3. Conventional Commits 形式でメッセージを提案

## フォーマット

1行目は「type(scope): subject」、1行あけて本文を書く

### type の種類
- feat: 新機能
- fix: バグ修正
- docs: ドキュメント
- style: フォーマット
- refactor: リファクタリング
- test: テスト
- chore: その他
```

使う場面の言い回しは `when_to_use` に分けました。`allowed-tools` は `git diff` と `git log` だけにして、ほかの git コマンドは普段どおり確認が出るようにしています。

### Step 3: 動作確認

Claude Code で「コミットメッセージを作って」と言うと、Skill を勝手に見つけて使ってくれます。お手軽です。自分で呼びたいときは `/commit-helper` と打てばOKです。

---

## Tips &amp; ベストプラクティス

> **ポイント**
>
> description が大事
> Claude が自動で見つけるときの判断材料なので、「いつ使うか」は具体的に書いておきましょう。キーワードを入れておくと見つけてもらいやすいです。使う場面の言い回しは `when_to_use` に分けて書けます。description と合わせて1,536文字で切られるので、一番大事な使いどころを先頭に置いておきましょう。

> **Tips**
>
> `SKILL.md` は 500行以下に
> 長すぎるとその分コンテキストを食います。細かいところは別ファイル（`DETAILS.md` とか）に分けちゃいましょう。

> **注意**
>
> allowed-tools は粒度を細かく
> 確認を省くためのフィールドなので、`Bash` とツール名だけ書くと<strong>任意のシェルコマンドが無確認で走る</strong>状態になります（普通に怖い）。`Bash(git diff *)` みたいにサブコマンドまで絞っておきましょう。`Bash(git *)` だと `git push` まで通ります。他人が書いた Skill を入れるときは、この行に加えて、本文が実行を頼むスクリプトの中身まで読んでから入れましょう。2026年12月には、人気 Skill の偽物が出回りました。確かめ方は[外部スキルを入れる前の点検手順](<https://kt-tech.blog/blogs/claude-code-skill-inspection>)にまとめています。

> **重要**
>
> 破壊的な Skill には disable-model-invocation
> DB の初期化やデプロイみたいに、勝手に走られると困るものは `disable-model-invocation: true` を付けて、自分で `/name` と打ったときだけ動くようにしておきます。

---

## 参考リンク

- [Claude Code: Skills（公式）](<https://code.claude.com/docs/en/skills>)
- [Claude Code: Settings（公式）](<https://code.claude.com/docs/en/settings>)
- [Conventional Commits](<https://www.conventionalcommits.org/>)
- [Claude Code の skill と slash command の境界線（別記事）](<https://kt-tech.blog/blogs/claude-code-skill-vs-command>)
- [外部スキルを入れる前の点検手順（別記事）](<https://kt-tech.blog/blogs/claude-code-skill-inspection>)

---

## まとめ

Claude Code Skills を使うと、毎回やっている作業を自動化できて、チームで同じワークフローも共有できます。

- Skills は Markdown ファイルを置くだけで使える
- パーソナル（`~/.claude/skills/`）とプロジェクト（`.claude/skills/`）が基本。同名なら<strong>パーソナルが勝つ</strong>
- frontmatter は全部任意。ただ description は書いておくと自動で使われやすい
- モノレポならサブディレクトリの `.claude/skills/` にも置ける
- 特定のファイルだけで効かせたいなら `paths`、呼んだあとだけ hooks を足したいなら `hooks`
- `allowed-tools` は<strong>事前承認</strong>であって制限ではない。制限したいなら `disallowed-tools` か `permissions.deny`
- 勝手に走られると困るものは `disable-model-invocation: true`

とりあえずひとつ、自分用の Skill を作ってみると便利さが分かると思います！
