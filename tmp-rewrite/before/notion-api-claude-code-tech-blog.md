# 【実践】Notion API × Claude Code で自動テックブログを構築する

- URL: https://kt-tech.blog/blogs/notion-api-claude-code-tech-blog
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Notion, Claude Code, TypeScript

## この記事でわかること

- Notion Integration を作って、対象ページに接続するまでの手順
- 技術記事を管理するデータベースのプロパティ設計
- Notion のページが properties（メタデータ）と children（ブロック）でできていること
- 見出し・コード・Callout の具体的な JSON の形
- 「Could not find database」など、最初に必ず踏むエラーの原因

## 前提

Notion アカウント（無料プランで可）。curl などで HTTP リクエストを投げれば十分です。Claude Code は必須ではありません。

> **ポイント**
>
> Notion APIとClaude Codeを組み合わせて、開発セッションの内容を自動でNotionに保存できるようにしてみました。データベース設計からAPI連携まで、実際にやった手順を書いていきます。

## はじめに

開発中に分かったことやトラブルシューティングの内容って残しておきたいんですが、手でメモを取るのは正直面倒です。Claude Codeで開発しながら、その内容をそのままNotionに記事として保存できたら便利ですよね。

この記事では、Notion APIを使ってClaude Codeから直接Notionにページを作る仕組みの作り方を書いていきます。

---

## システム全体像

まずは、作るものの全体像をmermaidで見ておきます。

```mermaid
flowchart LR
    A[Claude Code] -->|API Call| B[Notion API]
    B -->|Create| C[Database]
    B -->|Create| D[Page]
    D -->|Contains| E[Blocks]
    
    subgraph Notion
        C
        D
        E
    end
    
    subgraph Block_Types
        E --> F[Heading]
        E --> G[Paragraph]
        E --> H[Code]
        E --> I[Callout]
    end
```

## Step 1: Notion Integrationの作成

### 1-1. Integration作成ページにアクセス

Notion APIを使うには、まずIntegration（統合）を作る必要があります。

1. [My integrations](<https://www.notion.so/my-integrations>) にアクセス
1. 「新しいインテグレーション」をクリック
1. 名前を入力（例: claude_code_integration）
1. 関連付けるワークスペースを選択

### 1-2. 権限設定

> **メモ**
>
> 必要な権限は下記です。
> • コンテンツを読み取る
> • コンテンツを挿入
> • コンテンツを更新

### 1-3. シークレットトークンの取得

Integrationを作ると、シークレットトークン（ntn_xxx...）が発行されます。このトークンは一度しか表示されないので、ちゃんと安全な場所に保存しておきましょう。

```bash
# 環境変数として設定（推奨）
export NOTION_API_TOKEN="ntn_xxxxxxxxxxxxx"
```

### 1-4. ページへの接続

> **注意**
>
> 大事: Integrationを作っただけでは、ページにはアクセスできません！
> Notionで対象ページを開いて、右上の「...」→「接続」から作ったIntegrationを追加してあげる必要があります（ここは割と忘れがち）。

---

## Step 2: データベース設計

### 2-1. テックブログ用プロパティ

技術記事を管理するのに使うプロパティは、下記のような構成にしました。

```mermaid
erDiagram
    TECH_ARTICLES {
        title Title PK
        multi_select Tags
        select Category
        select Status
        date Created
    }
```

### 2-2. カテゴリの選択肢

- トラブルシューティング - エラー解決、デバッグ記録
- 設定・環境構築 - 開発環境、ツール設定
- 実装 - 機能開発、コーディング
- 設計 - アーキテクチャ、設計パターン
- 学習メモ - 新しい技術、概念の学び

### 2-3. APIでデータベースを作成

```bash
curl -X POST "https://api.notion.com/v1/databases" \
  -H "Authorization: Bearer $NOTION_API_TOKEN" \
  -H "Notion-Version: 2022-06-28" \
  -H "Content-Type: application/json" \

  -d '{
    "parent": {"page_id": "親ページのID"},
    "title": [{"text": {"content": "Tech Articles"}}],
    "properties": {
      "Title": {"title": {}},
      "Tags": {
        "multi_select": {
          "options": [
            {"name": "React", "color": "blue"},
            {"name": "TypeScript", "color": "blue"}
          ]
        }
      },
      "Category": {
        "select": {
          "options": [
            {"name": "実装", "color": "purple"},
            {"name": "設計", "color": "orange"}
          ]
        }
      },
      "Status": {
        "select": {
          "options": [
            {"name": "Draft", "color": "gray"},
            {"name": "Published", "color": "green"}
          ]
        }
      },
      "Created": {"date": {}}
    }
  }'
```

---

## Step 3: ページ作成の実装

### 3-1. API呼び出しのシーケンス

Notion APIでページを作るときの流れは、だいたい下記のような感じです。

```mermaid
sequenceDiagram
    participant C as Claude Code
    participant A as Notion API
    participant D as Database
    participant P as Page
    
    C->>A: POST /pages
    A->>D: Validate parent
    A->>P: Create page
    A->>P: Add blocks
    A-->>C: Return page object
```

### 3-2. プロパティとブロックの指定

```typescript
const pageData = {
  parent: { database_id: "データベースID" },
  icon: { type: "emoji", emoji: "📝" },
  cover: {
    type: "external",
    external: { url: "https://images.unsplash.com/..." }
  },
  properties: {
    Title: { title: [{ text: { content: "記事タイトル" } }] },
    Tags: { multi_select: [{ name: "React" }] },
    Category: { select: { name: "実装" } },
    Status: { select: { name: "Published" } },
    Created: { date: { start: "2026-01-19" } }
  },
  children: [
    // ブロックの配列（後述）
  ]
};
```

### 3-3. 主要なブロックタイプ

Notionのコンテンツは「ブロック」の集まりでできています。よく使うブロックタイプをいくつか紹介します。

> **ポイント**
>
> 見出し（heading_2, heading_3）

```json
{
  "type": "heading_2",
  "heading_2": {
    "rich_text": [{ "text": { "content": "セクションタイトル" } }]
  }
}
```

> **メモ**
>
> コードブロック（code）- 言語指定が可能

```json
{
  "type": "code",
  "code": {
    "rich_text": [{ "text": { "content": "console.log('Hello');" } }],
    "language": "typescript"
  }
}
```

> **ポイント**
>
> Callout（強調ボックス）- アイコンと背景色を指定

```json
{
  "type": "callout",
  "callout": {
    "rich_text": [{ "text": { "content": "重要なポイント" } }],
    "icon": { "type": "emoji", "emoji": "💡" },
    "color": "blue_background"
  }
}
```

---

## Step 4: 実践的な記事作成

### 4-1. Zenn/Qiita品質のテンプレート

```typescript
const articleBlocks = [
  // 概要Callout
  {
    type: "callout",
    callout: {
      rich_text: [{ text: { content: "この記事の概要..." } }],
      icon: { type: "emoji", emoji: "💡" },
      color: "blue_background"
    }
  },
  // 目次
  { type: "table_of_contents", table_of_contents: { color: "gray" } },
  // はじめに
  { type: "heading_2", heading_2: { rich_text: [{ text: { content: "はじめに" } }] } },
  { type: "paragraph", paragraph: { rich_text: [{ text: { content: "背景説明..." } }] } },
  // この記事でわかること
  { type: "heading_2", heading_2: { rich_text: [{ text: { content: "この記事でわかること" } }] } },
  { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ text: { content: "学べること1" } }] } },
  // ... 続く
];
```

---

## Tips: よくあるエラーと対処法

> **重要**
>
> 1. 「Could not find database」エラー
> → Integrationがページに接続されていないです。Notionで「接続」を追加しましょう。最初はほぼ確実にこれを踏むと思います。

> **重要**
>
> 1. 「Invalid request」エラー
> → JSONの構造が間違っています。特にrich_textは配列じゃないとダメなので注意です。

> **重要**
>
> 1. 「Unauthorized」エラー
> → トークンが違うか、`Authorization: Bearer` の形式が崩れています。環境変数が展開されずに空文字列になっているパターンも結構多いので、`echo $NOTION_API_TOKEN` で一旦確かめてみてください。

> **ポイント**
>
> `Notion-Version` ヘッダーは<strong>日付で固定する</strong>仕様で、指定した日付の振る舞いが保たれるみたいです。この記事の `2022-06-28` は今も動くんですが、<strong>新しい版だとデータベース周りのモデルが変わっています</strong>（データソースという層が入りました）。上げるときはレスポンスの形が変わるので、差分を見てからにした方がいいと思います。

---

## 参考リンク

- [Notion API 公式ドキュメント](<https://developers.notion.com/>)
- [Notion Integration 作成](<https://www.notion.so/my-integrations>)
- [Block types reference](<https://developers.notion.com/reference/block>)

---

## まとめ

- Notion Integrationを作って、対象ページに接続する（これを忘れると何も見えない）
- データベースはTitle, Tags, Category, Status, Createdくらいのプロパティで十分
- ページはproperties（メタデータ）とchildren（ブロック）でできている
- ブロックタイプさえ分かれば、割とリッチなページも作れる

ここからClaude Code Skills と組み合わせると、開発セッションの内容を自動で記事化する仕組みも作れます。具体的な設計は [Claude Code × Notion で開発セッションを自動記事化する仕組み](<https://kt-tech.blog/blogs/claude-code-notion-auto-article>) に書いています。

あと、ここで作ったデータベースを Next.js から読んで実際のブログにする部分は [Notion API でブログシステムを構築する](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>) で扱っています。
