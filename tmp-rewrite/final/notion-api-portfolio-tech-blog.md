# Notion API でポートフォリオ風テックブログを構築する

- URL: https://kt-tech.blog/blogs/notion-api-portfolio-tech-blog
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Notion, Claude Code

## この記事でわかること

- Notion をブログのバックエンドにするために最初にやった 5 つの作業
- Notion MCP の認証が進まなかったときの回避策（Integration のトークンで直接 API を叩く）
- Integration を作っても検索結果が空になる原因（ページ側での接続が必要）

## 前提

Notion のワークスペースと、Integration を作成できる権限があること。Claude Code を使いますが、curl でも同じことはできます。

> **ポイント**
>
> Notion API を使って、ポートフォリオ風のテックブログを作ってみたときの記録です。ついでに Claude Code の Skill 機能と組み合わせて、開発セッションを自動で記事化する仕組みも作りました。

## やったこと

1. Claude Code Skills の理解と活用
1. session-to-notion Skill の作成（自動記事化機能）
1. Notion Integration の作成と API 接続
1. Tech Articles データベースの設計・構築
1. ポートフォリオページのデザイン・実装

## 技術スタック

- Notion API (2022-06-28)
- Claude Code Skills（Markdown形式の指示書）
- curl / Bash（API呼び出し）

## 詰まったポイント

### 1. Notion MCP の認証問題

Notion MCP サーバーが「Needs authentication」のまま、なぜか認証フローが始まりませんでした...。

> **Tips**
>
> 解決策: 一旦 MCP は諦めて、Notion Integration を作ってシークレットトークンで直接 API を叩く形に切り替えました。

### 2. Integration のページアクセス権限

Integration を作ったのに、検索結果が空で返ってきました。う〜ん謎。

> **Tips**
>
> 解決策: Notion 側で対象ページを開いて、「接続」メニューから Integration を追加してあげる必要がありました。作っただけじゃダメなんですね。

## 作成した Skill 構成

```bash
~/.claude/skills/session-to-notion/
├── SKILL.md           # メインの指示書
├── MASKING_RULES.md   # 機密情報マスキングルール
└── CONFIG.md          # Notion API設定情報
```

この Skill の中身（3 フェーズの設計）は、別記事の [Claude Code × Notion で開発セッションを自動記事化する仕組み](<https://kt-tech.blog/blogs/claude-code-notion-auto-article>) で詳しく書いています。

## ページ構成

- 👨‍💻 About Me - 自己紹介とモットー
- 🔗 Connect - SNSリンク（GitHub, Qiita, Tech Blog等）
- ⚡ Tech Stack - スキルセット（カラフルなCalloutで表示）
- 📝 Tech Articles - 記事データベース

## 学び

- Notion API でページ・データベースの作成とか、ブロックの追加はできる
- ビュー設定（ギャラリー/テーブルとか）はこの時点だと API から変えられなかったので、UI 側で設定した
- Claude Code Skills は `~/.claude/skills/` に Markdown を配置するだけで使える
- 機密情報のマスキングルールを決めておくと、安心して記事化できる

> **メモ**
>
> <strong>後日談</strong>: ここで作った Notion のデータベースが、なんとその後このブログ（[kt-tech.blog](<http://kt-tech.blog/>)）のバックエンドそのものになりました。Next.js 側からどう取得して表示しているかは [Notion API でブログシステムを構築する](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>)、microCMS からの乗り換えの経緯は [microCMSからNotion APIへブログCMSを完全移行する](<https://kt-tech.blog/blogs/microcms-to-notion-api-migration>) にあります。
