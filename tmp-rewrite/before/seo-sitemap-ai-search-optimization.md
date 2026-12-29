# 【設定・環境構築】SEO完全対策 — sitemap動的生成からAI検索対応まで

- URL: https://kt-tech.blog/blogs/seo-sitemap-ai-search-optimization
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-21
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Next.js, Cloudflare

## この記事でわかること

- next-sitemap だと Edge Runtime の動的ルートが sitemap に入らない問題と、sitemap.ts への置き換え
- AI クローラーを robots.txt で明示的に扱う書き方と llms.txt
- sitemap の ping 通知が廃止されているということ（代わりに何をするか）
- Indexing API が一般ブログでは使えないという前提

## 前提

Next.js App Router のブログを運用していること。Search Console にサイトを登録済みだと進めやすいです。

> <strong>概要</strong>: ブログのSEOをまとめて見直した話です。sitemapの動的生成、robots.txt、JSON-LD構造化データ、RSSフィード、OGPの動的生成、llms.txtでのAI検索対応、Search Console APIとの連携まで。

## はじめに

Search Consoleを見てみたら、sitemapに記事のURLが1件も入っていませんでした...笑 しかもTOPのog:titleが「TOPページ」という何の意味もないものになっていて、これはまずいなと。なので一つずつ直していった記録です。

## 1. sitemapの問題と対策

`next-sitemap`はビルド時の静的ページしか拾ってくれず、Edge Runtimeの動的ルートは対象外でした。なのでApp Router標準の`sitemap.ts`に置き換えました。

```typescript
// src/app/sitemap.ts
export default async function sitemap() {
  const { contents } = await getList();
  return [
    { url: siteUrl, priority: 1.0 },
    ...contents.map(blog => ({
      url: `${siteUrl}/blogs/${blog.id}`,
      lastModified: new Date(blog.updatedAt),
      priority: 0.8,
    })),
  ];
}
```

結果、sitemapに入るURLが7件→<strong>61件</strong>になりました。だいぶマシになった。

## 2. robots.txtとAIクローラー

`robots.ts`で`/searches`をdisallowにして、AIクローラーは明示的にAllowしています。

```typescript
rules: [
  { userAgent: '*', allow: '/', disallow: ['/searches'] },
  { userAgent: 'GPTBot', allow: '/' },
  { userAgent: 'ClaudeBot', allow: '/' },
  { userAgent: 'PerplexityBot', allow: '/' },
]
```

## 3. llms.txt

LLM向けにサイトを説明するファイルです。robots.txtのAI版みたいなものですね。

```javascript
# kt-tech.blog
> 実践的な技術記事とエンジニアリングの知見を発信
## Topics
- Next.js / React / TypeScript
- Cloudflare Pages / Workers
...
```

## 4. Search Console API連携

GCPのサービスアカウントでSearch Console APIにつないで、検索パフォーマンスとインデックスの状況をAPIから取れるようにしました。sitemapの再送信もAPIでやっています。

## 5. CI/CDに組み込み

デプロイのあとに、検索エンジンへ sitemap の更新を通知していました。

```yaml
- name: Notify search engines
  run: |
    curl -s "https://www.google.com/ping?sitemap=https://kt-tech.blog/sitemap.xml"
    curl -s "https://www.bing.com/ping?sitemap=https://kt-tech.blog/sitemap.xml"
```

> **重要**
>
> <strong>この ping はもう効きません。</strong>Google は <strong>2023 年 6 月に sitemap の ping エンドポイントを廃止</strong>しています（「使われ方の大半がスパムだった」という理由みたいです）。Bing も同じく非推奨です。<strong>今は robots.txt に sitemap の URL を書いておけば十分</strong>で、クローラが自分で取りに来てくれます。早く知らせたいときは Search Console で手動送信するか、Bing 系なら <strong>IndexNow</strong> を使いましょう。

## Tips

> **Tips**
>
> `next-sitemap` は Edge Runtime の動的ルートを拾ってくれないので、App Router の `sitemap.ts` を使うのがいいと思います

> **Tips**
>
> Indexing API は普通のブログでは使えません（JobPosting / BroadcastEvent 専用）。sitemap を置いて気長に待ちましょう

> **Tips**
>
> AI クローラーの許可はちゃんと明示的に書いておく。逆に<strong>学習に使われたくないなら、ここで disallow すればOK</strong>

## 参考リンク

- [Next.js Metadata - Sitemap](<https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap>)
- [llms.txt Specification](<https://llmstxt.org/>)
- [Search Console API](<https://developers.google.com/webmaster-tools/v1/api_reference_index>)
- [IndexNow](<https://www.indexnow.org/>)
- [Search Consoleの「検出 - インデックス未登録」を18記事分解消した全手順（別記事）](<https://kt-tech.blog/blogs/search-console-detected-not-indexed-fix>)

## まとめ

- sitemap の URL を 7 件 → 61 件に増やした
- AI クローラーを明示的に許可して、llms.txt も追加
- Search Console API でインデックスの状況を見られるようにした
- <strong>sitemap の ping 通知は廃止済み</strong>。robots.txt に sitemap を書いておけばよい
