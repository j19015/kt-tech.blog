# 【移行ガイド】microCMSからNotion APIへブログCMSを完全移行する

- URL: https://kt-tech.blog/blogs/microcms-to-notion-api-migration
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Notion, Next.js, TypeScript

## この記事でわかること

- コンポーネントを触らずに、API クライアントだけを差し替える移行戦略
- Slug プロパティに旧 ID を持たせて、既存 URL を一つも変えずに移行する方法
- Notion SDK v5 で databases が dataSources に変わった件
- ビルド時にレート制限でタイムアウトしたときの逃げ方

## 前提

Next.js 13（App Router）、Notion API トークン、移行元のヘッドレス CMS が稼働中であること。

> <strong>概要</strong>: microCMSで運用していた技術ブログをNotionに完全移行した記録です。20記事のデータ移行、Notion APIクライアントの実装、ISR対応、URL維持まで、移行でやったことを一通りまとめました。

## はじめに

microCMS で運営していた技術ブログ（Next.js 13 App Router）を Notion に完全移行しました。理由は、<strong>記事を書く場所を Notion にまとめたかった</strong>のと、開発セッションを自動で記事にする仕組みと繋げたかったからです。ただ、<strong>既存の URL（</strong><strong>`/blogs/{microCMS-ID}`</strong><strong>）は維持する</strong>必要がありました。

---

## 1. 移行計画

### 全体のアプローチ

既存のmicroCMSのインターフェース（`getList`, `getDetail`, `getCategoryList`とか）はそのままにして、バックエンドだけNotionに差し替える方針にしました。

```text
microCMS API ──→ libs/microcms.ts ──→ コンポーネント
                      ↓ 置換
Notion API   ──→ libs/notion.ts   ──→ コンポーネント（変更なし）
```

### Notion DBの設計

Tech Articles Databaseに下記のプロパティを足しました。

| プロパティ | 型 | 用途 |
| --- | --- | --- |
| Slug | rich_text | microCMS IDを保持（URL維持） |
| Eyecatch | url | アイキャッチ画像URL |
| Source | select | microCMS / Notion（データ元の識別） |

既存プロパティ: Title, Category(select), Tags(multi_select), Status(select), Created(date)

## 2. データ移行

### microCMSからのエクスポート

microCMS JS SDKで全記事を取ってきて、JSONファイルに書き出しました。

```javascript
const [blogs, categories, tags] = await Promise.all([
  client.getList({ endpoint: 'blogs', queries: { limit: 100 } }),
  client.getList({ endpoint: 'categories', queries: { limit: 100 } }),
  client.getList({ endpoint: 'tags', queries: { limit: 100 } }),
]);
```

### Notionへのインポート

Notion MCP（Model Context Protocol）経由でページを一括作成しました。各記事のプロパティとMarkdown本文はそのまま移しています。

<strong>ポイントは下記です。</strong>

- `Slug`にmicroCMSのIDを設定 → URLが変わらない
- `Source: "microCMS"`で移行元を識別
- カバー画像にeyecatch画像を設定
- タグのマッピング（例: microCMSの"Zustand" → Notionの"zustand"）

## 3. Notion APIクライアント実装

### SDK v5の変更点

`@notionhq/client` v5では`databases.query`がなくなって、`dataSources.query`に変わっています。

```typescript
// v4以前
const response = await notion.databases.query({ database_id: DB_ID });

// v5
const response = await notion.dataSources.query({ data_source_id: DS_ID });
```

### 型定義の互換性維持

microCMSの型（Blog, Tag, Category）はそのまま残して、Notionのページデータから変換する形にしました。

```typescript
export type Blog = {
  id: string;      // Slug（URLパス用）
  title: string;
  body: string;    // Blocks → Markdown変換
  eyecatch?: { url: string };
  category?: Category;
  tags?: Tag[];
  createdAt: string;
  // ...MicroCMSDate互換フィールド
};
```

### Blocks → Markdown変換

Notion APIのブロックデータをMarkdownに変換する`blocksToMarkdown`関数を作りました。heading, paragraph, code, image, list, table, bookmark, calloutあたりに対応しています。

## 4. ISRでのレート制限対策

### 問題

全48記事を静的生成しようとしたら、Notion APIのレート制限（3リクエスト/秒）に引っかかってビルドがタイムアウトしました...。

### 解決策

1. <strong>generateStaticParamsを空配列に</strong> — ビルド時にページを生成しない
1. <strong>revalidate = 3600</strong> — ISRで初回アクセス時に生成、1時間キャッシュ
1. <strong>リクエスト内のメモ化</strong> — 同じリクエストの中で同じ API を何度も叩かないようにする

> **重要**
>
> 3 のメモ化は、<strong>React の </strong><strong>`cache()`</strong><strong> を使ってリクエスト単位に閉じる</strong>ようにしてください。モジュールスコープの変数に貯めると、Workers や Lambda では<strong>インスタンスが使い回されて古い一覧が返り続けます</strong>（新記事を公開しても出てこない）。僕はこれで一回やらかしてます...。

```typescript
export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return []; // ビルド時には生成しない
}
```

## 5. URL維持の仕組み

### Slugプロパティの活用

`getDetail`では、まずSlugプロパティで探して、見つからなければNotion Page IDで探すフォールバックにしています。

```typescript
export const getDetail = async (slug: string) => {
  const response = await notion.dataSources.query({
    data_source_id: DATABASE_ID,
    filter: { property: 'Slug', rich_text: { equals: slug } },
  });
  if (response.results.length === 0) {
    const page = await notion.pages.retrieve({ page_id: slug });
    return pageToBlog(page, true);
  }
  return pageToBlog(response.results[0], true);
};
```

---

## Tips

> **Tips**
>
> Notion SDK v5 では `databases` のメソッドが `dataSources` に移っています。パラメータ名も `database_id` → `data_source_id` に変わっているので注意です

> **Tips**
>
> `encodeURIComponent` で Slug を生成すれば、日本語のカテゴリ名も URL セーフに扱えます

> **Tips**
>
> Notion の multi_select に存在しないタグを指定するとエラーになります。先に DB スキーマを更新してタグを足しておきましょう

> **Tips**
>
> `.next` のキャッシュを消さないと、dev サーバーが古いデータを返すことがあります。そのときは `rm -rf .next` で一旦消せば直ります

## 参考リンク

- [Notion API 公式ドキュメント](<https://developers.notion.com/>)
- [@notionhq/client（npm）](<https://www.npmjs.com/package/@notionhq/client>)
- [Next.js: ISR](<https://nextjs.org/docs/app/guides/incremental-static-regeneration>)
- [Notion APIでブログシステムを構築する（別記事）](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>)
- [Cloudflare Pages → Workers 移行で遭遇したEdge Runtime問題集（別記事）](<https://kt-tech.blog/blogs/cloudflare-edge-runtime-issues>)

## まとめ

- microCMSからNotionへの移行は、<strong>APIクライアントの差し替え</strong>が中心で、コンポーネント側はほぼ触らずに済む
- Notion SDK v5では`dataSources.query`を使う（`databases.query`は廃止）
- <strong>SlugプロパティでmicroCMSのIDを保持</strong>しておけば、既存のURLはそのまま維持できる
- ISR とリクエスト内のメモ化で<strong>Notion API のレート制限を回避</strong>（モジュールスコープには貯めない）
- 移行してからは記事の管理がNotionにまとまって、運用はかなりシンプルになった
