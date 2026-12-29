# 【自動化】Claude Code × Notion で開発セッションを自動記事化する仕組み

- URL: https://kt-tech.blog/blogs/claude-code-notion-auto-article
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Claude Code, Notion, 自動化

## この記事でわかること

- 「記事化して」の一言で走る 3 フェーズ（提案→作成→保存）の設計
- セッションを複数の記事に分けるときの判断基準
- 公開前に機密情報を落とすマスキングを、別ファイルに分けて持たせる構成
- Notion に保存するときのプロパティとカテゴリ分類の自動化

## 前提

Claude Code がインストール済みで、Skills の基本を知っていること。Notion API のインテグレーション設定が済んでいること（別記事「Notion API × Claude Code で自動テックブログを構築する」参照）。

> **ポイント**
>
> Claude Codeで開発している途中に分かったことを、「記事化して」の一言でNotionに保存できる仕組みを作りました。機密情報のマスキングも勝手にやってくれるので、割とそのまま公開できる記事が出てきます。

## はじめに

開発中に詰まったこととか、それをどう解決したかとか、新しく知ったこととか。どれも残しておきたいんですが、後で記事にしようと思っても、時間が経つと細かいところを結構忘れちゃうんですよね...。

そこでClaude Code Skillsを使って、開発セッション中に「記事化して」と言うだけで、その場で記事を作ってNotionに保存できるようにしました。この記事では、その仕組みの全体像と作り方を書いていきます。

---

## システム全体像

自動記事化の仕組みは、下記の3つのフェーズに分かれています。

```mermaid
flowchart TD
    A[ユーザー: 記事化して] --> B[Phase 1: 提案]
    B --> C{セッション分析}
    C --> D[記事候補を表示]
    D --> E[ユーザーが選択]
    E --> F[Phase 2: 作成]
    F --> G[Zenn/Qiita品質で記事生成]
    G --> H[機密情報マスク]
    H --> I[Phase 3: 保存]
    I --> J[Notion API呼び出し]
    J --> K[記事リンクを報告]
```

## Phase 1: 記事候補の提案

### セッション分析のポイント

「記事化して」と言われたら、まずセッションの中身を見て、記事にできそうな候補を出してもらいます。

> **メモ**
>
> 記事の分け方の目安:
> • 技術トピックが違うなら別記事に
> • 1記事は5-10分で読めるくらい
> • 関係が深い内容はまとめる

### 提案フォーマット

```markdown
## 📝 記事化できそうな内容

| # | タイトル案 | 内容 | 想定読者 |
|---|-----------|------|---------|
| 1 | **Claude Code Skillsの作り方** | スキル定義の基本 | 初心者 |
| 2 | **Notion API連携の実装** | DB設計とAPI呼び出し | 中級者 |

どの記事から書きますか？
```

---

## Phase 2: 記事作成

### Zenn/Qiita品質の記事構成

技術記事としてあった方がいいセクションは、必ず入れるようにしています。

```mermaid
stateDiagram-v2
    [*] --> 概要Callout
    概要Callout --> 目次
    目次 --> はじめに
    はじめに --> この記事でわかること
    この記事でわかること --> 対象読者
    対象読者 --> 前提条件
    前提条件 --> 本文セクション
    本文セクション --> Tips
    Tips --> 参考リンク
    参考リンク --> まとめ
    まとめ --> [*]
```

### 品質チェックリスト

- <input type="checkbox" disabled> タイトルが具体的で検索されやすいか
- <input type="checkbox" disabled> 目次（table_of_contents）があるか
- <input type="checkbox" disabled> 「この記事でわかること」があるか
- <input type="checkbox" disabled> 対象読者が明記されているか
- <input type="checkbox" disabled> コード例に言語指定があるか
- <input type="checkbox" disabled> 適切な見出し階層（h2 → h3）になっているか
- <input type="checkbox" disabled> Calloutや表で視覚的にわかりやすいか
- <input type="checkbox" disabled> 参考リンクがあるか
- <input type="checkbox" disabled> 機密情報がマスクされているか

---

## Phase 3: Notionへの保存

### 保存時の装飾

記事をNotionに保存するときに、下記の装飾も自動で付けてもらいます。

- アイコン: 記事内容に合った絵文字
- カバー画像: Unsplashから技術系の画像
- プロパティ: Title, Tags, Category, Status, Created

### カテゴリ分類

```mermaid
graph LR
    A[記事内容] --> B{分類}
    B -->|エラー解決| C[トラブルシューティング]
    B -->|環境設定| D[設定・環境構築]
    B -->|機能実装| E[実装]
    B -->|設計判断| F[設計]
    B -->|新技術| G[学習メモ]
```

---

## Skillファイルの構成

Skill自体は、下記の3つのファイルに分けています。

```bash
~/.claude/skills/session-to-notion/
├── SKILL.md          # メインの指示ファイル
├── CONFIG.md         # Notion API設定
└── MASKING_RULES.md  # マスキングルール
```

> **Tips**
>
> マスキングルールを別ファイルにしているのは、<strong>Skill 本体がどんどん太っていくのを避けたかった</strong>からです。skill はディレクトリを持てるので、参照資料は分けておいて、必要なときだけ読ませる形にできます。

### SKILL.md の構成

```yaml
---
name: session-to-notion
description: セッション内容を記事化してNotionに保存
user-invocable: true
---

# Phase 1: 記事候補の提案
[提案ルール]

# Phase 2: 記事作成（Zenn/Qiita品質）
[必須セクション構成]
[品質チェックリスト]

# Phase 3: Notionへの保存
[API設定]
[プロパティ設定]

# 機密情報のマスキング
[マスキングルール参照]
```

---

## 実際の使用例

```mermaid
sequenceDiagram
    actor U as ユーザー
    participant C as Claude Code
    participant S as Skill
    participant N as Notion API
    
    U->>C: 記事化して
    C->>S: session-to-notion スキル発動
    S->>S: セッション分析
    S->>U: 記事候補を提案
    U->>S: 1番を選択
    S->>S: Zenn品質で記事生成
    S->>S: 機密情報マスク
    S->>N: POST /pages
    N-->>S: 記事URL
    S->>U: 記事を保存しました！
```

---

## Tips: 記事品質を上げるコツ

> **ポイント**
>
> 1. タイトルは具体的に
> 「Reactのエラー解決」→「React useEffect の無限ループを解決する3つの方法」みたいな感じです

> **ポイント**
>
> 1. コード例はちゃんと動くものを
> 断片的なコードじゃなくて、コピペで動くサンプルにしておくと親切です

> **ポイント**
>
> 1. 図はどんどん使う
> mermaidでフローチャートやシーケンス図を入れると、かなり読みやすくなります

---

## 参考リンク

- [Claude Code: Skills（公式）](<https://code.claude.com/docs/en/skills>)
- [Notion API ドキュメント](<https://developers.notion.com/>)
- [Mermaid 記法](<https://mermaid.js.org/>)
- [Notion API × Claude Code で自動テックブログを構築する（別記事）](<https://kt-tech.blog/blogs/notion-api-claude-code-tech-blog>)
- [Claude Code Skills 入門（別記事）](<https://kt-tech.blog/blogs/claude-code-skills-guide>)

---

## まとめ

- 「記事化して」の一言で3フェーズの処理が走る
- Phase 1で記事候補を出して、ユーザーが選ぶ
- Phase 2でZenn/Qiita品質の記事を作る
- Phase 3で機密情報をマスクしてNotionに保存する
- Skillファイルは3つに分けておくと管理が楽

これを入れておくと、開発中に分かったことをその場で残せるので、ブログを続けるハードルが結構下がると思います。地味にありがたい仕組みです。
