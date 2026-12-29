# 【実装】Notion APIでブログシステムを構築する（Next.js 13 App Router × SDK v5）

- URL: https://kt-tech.blog/blogs/notion-api-blog-system-nextjs
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, Notion, TypeScript

## この記事でわかること

- Notion SDK v5 で変わった API（databases → dataSources）の使い方
- Notion の Block を Markdown に変換する実装
- Notion API のレート制限をどこで逃げるか（そしてモジュールスコープに貯めてはいけない理由）
- スキーマからカテゴリ・タグの選択肢を動的に取る方法

## 前提

Node.js 18 以上、Next.js 13（App Router）、@notionhq/client v5。Notion のインテグレーションが作成済みであること。

> <strong>概要</strong>: Notion SDK v5とNext.js 13 App Routerを使って、Notionをバックエンドにしたブログシステムを作る方法をまとめました。dataSources API、Blocks→Markdown変換、ISR設定とか、実装の中身を順番に見ていきます。

## はじめに

NotionをヘッドレスCMSにして、Next.jsでブログを作るやり方が最近結構注目されている気がします。公式SDKのv5でAPIが大きく変わったので、今の書き方でまとめておこうと思います。

---

## 1. Notion SDK v5のセットアップ

### インストール

```bash
npm install @notionhq/client
```

### クライアント初期化

```typescript
import { Client } from '@notionhq/client';

const notion = new Client({ auth: process.env.NOTION_API_KEY });
```

### v5での主要な変更点

| v4以前 | v5 |
| --- | --- |
| notion.databases.query() | notion.dataSources.query() |
| database_id パラメータ | data_source_id パラメータ |
| notion.databases.retrieve() | notion.dataSources.retrieve() |

## 2. データベース設計

### 推奨プロパティ構成

| プロパティ | 型 | 説明 |
| --- | --- | --- |
| Title | title | 記事タイトル |
| Slug | rich_text | URLパス用のスラッグ |
| Category | select | カテゴリ分類 |
| Tags | multi_select | 技術タグ |
| Status | select | Draft / Published / Archived |
| Created | date | 公開日 |
| Eyecatch | url | アイキャッチ画像URL |

## 3. 記事一覧の取得

```typescript
export const getList = async () => {
  const allPages = [];
  let cursor;
  do {
    const response = await notion.dataSources.query({
      data_source_id: DATABASE_ID,
      start_cursor: cursor,
      page_size: 100,
      filter: {
        property: 'Status',
        select: { equals: 'Published' },
      },
      sorts: [{
        property: 'Created',
        direction: 'descending',
      }],
    });
    allPages.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);

  const contents = await Promise.all(
    allPages.map(page => pageToBlog(page, false))
  );
  return { contents, totalCount: contents.length };
};
```

## 4. Blocks → Markdown変換

Notionの記事本文は、Blockオブジェクトの配列で返ってきます。これをMarkdownに変換していきます。

```typescript
async function blocksToMarkdown(blockId: string): Promise<string> {
  const blocks = [];
  let cursor;
  do {
    const response = await notion.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: 100,
    });
    blocks.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);

  const lines = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading_1':
        lines.push('# ' + richTextToPlain(block.heading_1.rich_text));
        break;
      case 'heading_2':
        lines.push('## ' + richTextToPlain(block.heading_2.rich_text));
        break;
      case 'paragraph':
        lines.push(richTextToMarkdown(block.paragraph.rich_text));
        break;
      case 'code':
        lines.push('```' + block.code.language + '\n' + richTextToPlain(block.code.rich_text) + '\n```');
        break;
      case 'image':
        const url = block.image.type === 'external'
          ? block.image.external.url
          : block.image.file.url;
        lines.push('![](' + url + ')');
        break;
      // ... 他のブロックタイプ
    }
    lines.push('');
  }
  return lines.join('\n');
}
```

### インライン装飾の変換

```typescript
function richTextToMarkdown(richText) {
  return richText.map(t => {
    let text = t.plain_text;
    if (t.annotations?.bold) text = '**' + text + '**';
    if (t.annotations?.italic) text = '*' + text + '*';
    if (t.annotations?.code) text = '`' + text + '`';
    if (t.href) text = '[' + text + '](' + t.href + ')';
    return text;
  }).join('');
}
```

## 5. ISR設定

Notion APIにはレート制限（3リクエスト/秒）があるので、全ページをビルド時に静的生成しようとするとタイムアウトします。なのでISRで逃げました。

```typescript
export const revalidate = 3600; // 1時間キャッシュ
export const dynamicParams = true;

export async function generateStaticParams() {
  return []; // ビルド時には生成しない
}
```

> **ポイント**
>
> <strong>ISR が使えるのは Node.js ランタイムの場合だけです。</strong>Cloudflare Pages の Edge Runtime では `revalidate` も `generateStaticParams()` も使えません。その場合はリクエスト時に取得して、<strong>`Cache-Control: s-maxage`</strong><strong> と CDN キャッシュで ISR 相当の振る舞いを作る</strong>ことになります。この辺のトレードオフは [Cloudflare Workers→Pages出戻り記](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>) に書いたので、よかったら見てみてください。

### リクエスト内のメモ化

同じリクエストの中で `getList()` が何度も呼ばれる（一覧と generateMetadata とか）のを防ぎたいなら、React の `cache()` を使うのがいいと思います。

```typescript
import { cache } from 'react';

export const getList = cache(async () => {
  // ... API呼び出し
  return result;
});
```

> **重要**
>
> <strong>モジュールスコープの変数（</strong><strong>`let listCache = null`</strong><strong> みたいな形）に貯めるのはやめましょう。</strong>僕は実際にこれをやって事故りました...。Cloudflare Workers や Lambda みたいな実行環境だと、<strong>インスタンス（isolate）が複数のリクエストで使い回される</strong>ので、一度埋まったキャッシュが生きている間ずっと返り続けるんですよね。その結果、<strong>新しい記事を公開しても一覧に出てこない</strong>（しかもリロードすると出たり出なかったりする）という、めちゃくちゃ厄介なバグになります。
>
> リクエストをまたぐキャッシュは、<strong>プロセスの外（CDN キャッシュや ISR）に任せる</strong>のが基本だと思います。

## 6. カテゴリ・タグ一覧の取得

カテゴリやタグの選択肢は、Notionのスキーマから直接selectオプションとして取ってこれます。

```typescript
export const getCategoryList = async () => {
  const db = await notion.dataSources.retrieve({
    data_source_id: DATABASE_ID
  });
  const options = db.properties.Category?.select?.options || [];
  return {
    contents: options.map(opt => ({
      id: encodeURIComponent(opt.name.toLowerCase()),
      name: opt.name
    }))
  };
};
```

---

## Tips

> **Tips**
>
> Notion の内部画像 URL（`file` タイプ）は <strong>1 時間で期限切れ</strong>になります。外部 URL の画像を使うか、R2 とかにアップロードして永続 URL にしておきましょう。キャッシュした HTML に埋めちゃうと、<strong>後から画像だけが壊れる</strong>ので原因に気づきにくいです（地味にハマるやつ）。

> **Tips**
>
> `dataSources.retrieve` でスキーマを取ってくれば、カテゴリやタグの選択肢をハードコードしなくて済みます

> **Tips**
>
> Notion API のレート制限（目安 3 req/s）に当たると <strong>429 だけじゃなく 503 も返ってきます</strong>。ビルド時に全記事を取る構成なら、リトライを入れておかないと<strong>一部の記事だけ黙って欠ける</strong>ことがあるので注意です。

## 参考リンク

- [Notion API公式](<https://developers.notion.com/>)
- [Next.js App Router](<https://nextjs.org/docs/app>)
- [@notionhq/client](<https://www.npmjs.com/package/@notionhq/client>)
- [microCMSからNotion APIへブログCMSを完全移行する（別記事）](<https://kt-tech.blog/blogs/microcms-to-notion-api-migration>)
- [Notion calloutブロックをNext.jsでカラフルUIにする（別記事）](<https://kt-tech.blog/blogs/notion-callout-ui-component>)

## まとめ

- Notion SDK v5では<strong>dataSources API</strong>を使う
- 記事本文はBlocks→Markdown変換で取ってくる
- レート制限は <strong>ISR や CDN キャッシュ</strong>で逃げる。<strong>モジュールスコープの変数に貯めない</strong>（isolate が使い回されて古いデータが居座る）
- カテゴリ・タグはスキーマから動的に取れる
- Notionは無料でもヘッドレスCMSとして普通に使える（個人ブログなら十分だと思います）
