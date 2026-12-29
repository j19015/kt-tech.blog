# 【設定・環境構築】Cloudflare Pages × Next.js のSSR応答を66倍高速化した全記録

- URL: https://kt-tech.blog/blogs/cloudflare-pages-ssr-66x-speedup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-20
- 最終更新: 2026-12-25
- カテゴリ: 設定・環境構築
- タグ: Next.js, Cloudflare

## この記事でわかること

- 記事ページの TTFB 4.23秒 → 0.064秒までの内訳（どの施策がどれだけ効いたか）
- API 呼び出しの並列化で 40〜50% 改善できるという実測
- Cache-Control ヘッダーだけでは Pages の動的応答が CDN キャッシュされないという落とし穴
- Cache Rule の具体的な設定手順と、RSC リクエストを除外すべき理由

## 前提

Cloudflare Pages で Next.js（Edge Runtime）を運用していること。Cloudflare ダッシュボードで Cache Rules を設定できる権限が必要です（無料プランで可）。

> 📌 <strong>概要</strong>: Cloudflare Pages上のNext.js（Edge Runtime + SSR）で、記事ページのTTFBが4秒超えだった問題を、API並列化・レート制限の撤廃・CDN Cache Rule設定の3つで<strong>0.06秒（66倍高速化）</strong>まで縮めた記録です。効いた施策も効かなかった施策も、正直にまとめています。

> **注意**
>
> <strong>これは 2026年3月に、Cloudflare Pages で動かしていた頃の記録です。</strong> このブログは2026年12月3日に Cloudflare Workers（OpenNext）へ移しました。移したあとの Worker の応答には、施策⑤の Cache Rule が適用されません。代わりに Workers Caching を使っています。詳しくは「[一度やめた Cloudflare Workers に、もう一度ブログを移した](<https://kt-tech.blog/blogs/cloudflare-pages-to-workers-again>)」に書いています。

## はじめに

Notion APIをCMSにした技術ブログを、Cloudflare Pages上のNext.js（Edge Runtime）で運用していたんですが、記事詳細ページのTTFB（Time to First Byte）が<strong>4秒超え</strong>という致命的な遅さでした...

SSGが使えないEdge Runtimeで、どうやって速くするか色々試行錯誤したので、その記録をまとめておきます。

## 1. 改善前の状況

### なぜ遅い？

Edge Runtimeでは`generateStaticParams()`が使えないので、全ページがSSRです。しかも記事詳細ページでは、下記のAPI呼び出しが<strong>直列</strong>で走っていました。

1. Notion API: 記事データ取得（Slug検索）
1. Notion API: ブロック一覧取得（本文）
1. Notion API: 記事一覧取得（サイドバー用）
1. 外部サイト: OGPデータ取得（リンクカード用）

さらにNotion APIのレート制限対策として、<strong>リクエストの間に350ms のsleep</strong>まで入れていました。

### 改善前の計測結果

| ページ | TTFB（初回） | TTFB（2回目） |
| --- | --- | --- |
| TOP `/` | 0.23s | 0.07s |
| 記事詳細 | <strong>4.23s</strong> | <strong>2.03s</strong> |
| 記事一覧 | 2.23s | 1.05s |
| カテゴリ | 1.50s | 0.72s |
| About | 0.36s | - |

記事詳細の4.23秒は完全にアウトですね。

## 2. 施策①: API呼び出しの並列化 — ✅ 効果大

まずは`getDetail()`と`getList()`を`Promise.all()`で同時に実行するように変えました。

### Before

```typescript
const blog = await getDetail(blogId);
const { contents } = await getList();
```

### After

```typescript
const [blog, { contents }] = await Promise.all([
  getDetail(blogId),
  getList(),
]);
```

同じようにカテゴリ・タグページでも並列化しています。

```typescript
const [{ contents }, category_show] = await Promise.all([
  getList(),
  getCategoryDetail(categoryId),
]);
```

### 効果

| ページ | Before | After | 改善率 |
| --- | --- | --- | --- |
| 記事詳細 | 4.23s | <strong>2.20s</strong> | 48%改善 |
| 記事一覧 | 2.23s | <strong>1.21s</strong> | 46%改善 |
| カテゴリ | 1.50s | <strong>0.85s</strong> | 43%改善 |

## 3. 施策②: レート制限sleepの削除 — ✅ 効果あり

Edge Runtimeでは<strong>リクエストごとに新しいWorkerインスタンス</strong>が起動します。なので、グローバル変数でレート制限してもそもそも意味がないんですよね。

```typescript
// Before: 350msの無駄なsleep
let lastRequestTime = 0;
async function notionFetch(path, options) {
  const elapsed = Date.now() - lastRequestTime;
  if (elapsed < 350) {
    await new Promise(r => setTimeout(r, 350 - elapsed));
  }
  lastRequestTime = Date.now();
  // ...
}

// After: sleepなし
async function notionFetch(path, options) {
  const res = await fetch(`${NOTION_API_BASE}${path}`, { /* ... */ });
  return res.json();
}
```

> **Tips**
>
> ビルド時（SSG）のレート制限は必要ですが、Edge Runtime のランタイムでは要らないです。環境によって考え方を変えましょう。

## 4. 施策③: OGPフェッチのタイムアウト短縮 — ✅ 微改善

リンクカードを作るためのOGPフェッチのタイムアウトを、3秒→1.5秒に縮めました。

```typescript
// Before
const response = await fetch(url, { signal: AbortSignal.timeout(3000) });

// After
const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
```

遅いサイトのOGPを待つ時間が減ります。効果は小さいですが、最悪のケースはちょっとマシになりました。

## 5. 施策④: Cache-Controlヘッダー — ❌ 効果なし

`next.config.js`のheaders()で、CDNキャッシュ用のヘッダーを設定してみました。

```javascript
async headers() {
  return [{
    source: '/blogs/:path*',
    headers: [
      { key: 'Cache-Control', value: 'public, s-maxage=3600, stale-while-revalidate=86400, max-age=0' },
    ],
  }];
}
```

<strong>結果: 効果なし。</strong> Cloudflare PagesのWorker応答はCDNのキャッシュレイヤーを通らないみたいで、`s-maxage`を設定してもCDNにキャッシュされませんでした。う〜ん。

> **重要**
>
> Cloudflare Pages の動的応答（Worker 経由）は、`Cache-Control` ヘッダーだけでは CDN にキャッシュされません。<strong>これは結構ハマりやすい落とし穴です。</strong>ヘッダーはちゃんと返っているのに `cf-cache-status: DYNAMIC` のままだったら、まさにこの状態です。

## 6. 施策⑤: Cloudflare Cache Rule — ✅ 劇的効果

CloudflareのダッシュボードからCache Ruleを設定しました。これが<strong>一番効きました</strong>。

### 設定手順

1. Cloudflare Dashboard → ゾーン選択 → <strong>Caching</strong> → <strong>Cache Rules</strong>
1. <strong>Create rule</strong>
1. 条件: URI Path starts with `/blogs/` OR `/categories/` OR `/tags/` OR `/archives/`
1. Edge TTL: <strong>Ignore cache-control header and use this TTL</strong> → `3600`秒
1. Deploy

> **注意**
>
> <strong>この条件だと TOP ページ（</strong><strong>`/`</strong><strong>）が入りません。</strong>上の計測で TOP の改善幅が小さいのはそのせいです。TOP も対象にしたいなら、パスの前方一致じゃなくて「ホスト名が一致する」条件にして、除外したいもの（`/api/` や RSC リクエスト）を AND で抜く形にするといいと思います。

> **重要**
>
> <strong>RSC リクエストは必ず除外してください。</strong>Next.js の App Router は、クライアント遷移のときに<strong>同じ URL に </strong><strong>`?_rsc=...`</strong><strong> を付けて別の形式のデータを取りにいきます</strong>。これを HTML と同じキーでキャッシュしちゃうと、直リンクで開いた人に HTML じゃなくて RSC ペイロードが返る、という地味に怖い事故になります。

### 効果

| ページ | 施策①②後 | Cache Rule後 | 改善率 |
| --- | --- | --- | --- |
| 記事詳細 | 2.20s | <strong>0.064s</strong> | <strong>34倍</strong> |
| 記事一覧 | 1.21s | <strong>0.073s</strong> | <strong>17倍</strong> |
| カテゴリ | 0.85s | <strong>0.067s</strong> | <strong>13倍</strong> |

`cf-cache-status: HIT`が返ってきて、Notion APIを呼ばずにCDNから直接返せるようになりました。これはかなり嬉しい。

## 7. 最終結果まとめ

| ページ | 改善前 | 最終 | 改善率 |
| --- | --- | --- | --- |
| 記事詳細 | <strong>4.23s</strong> | <strong>0.064s</strong> | <strong>66倍</strong> |
| 記事一覧 | <strong>2.23s</strong> | <strong>0.073s</strong> | <strong>30倍</strong> |
| カテゴリ | <strong>1.50s</strong> | <strong>0.067s</strong> | <strong>22倍</strong> |

## Tips

> **Tips**
>
> <strong>Cache Rule は無料プランでも使えます。</strong>API の権限がなくてもダッシュボードから設定できます

> **Tips**
>
> <strong>初回アクセス（MISS）だけは 1〜2 秒かかります。</strong>それも嫌なら、cron とかでキャッシュを温める仕組みが要ります

> **Tips**
>
> <strong>`CDN-Cache-Control`</strong><strong> ヘッダーも Pages Worker の応答では効きません。</strong>素直に Cache Rule を使いましょう

> **Tips**
>
> <strong>Edge Runtime のグローバル変数は、リクエスト間で保持されない前提で作っておくのが安全です。</strong>レート制限の sleep はランタイムでは意味がないです。逆に、<strong>キャッシュのつもりでグローバル変数に貯めるのも危ない</strong>です（isolate が使い回されて、古いデータが居座ったりする）

> **注意**
>
> <strong>Cache Rule は一回入れたら終わり、ではないです。</strong>ホスティング先を乗り換えたり、プロジェクトを作り直したりすると、条件が合わなくなって<strong>何も言わずに効かなくなります</strong>。遅いなと思ったら、とりあえず `curl -I` で `cf-cache-status` を見るのが早いです。

## 参考リンク

- [Cloudflare Cache Rules ドキュメント](<https://developers.cloudflare.com/cache/how-to/cache-rules/>)
- [next-on-pages GitHub](<https://github.com/cloudflare/next-on-pages>)
- [Cloudflare CDN-Cache-Control](<https://developers.cloudflare.com/cache/concepts/cache-control/>)
- [Cloudflare Workers→Pages出戻り記（別記事）](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>)

## まとめ

- <strong>一番効いたのはCloudflare Cache Rule</strong>（CDNキャッシュを強制）。これだけで20-60倍以上速くなりました
- API並列化は地味ですが堅実に40-50%改善します。コードを変えるだけで済むのもありがたい
- `Cache-Control`ヘッダーだけではPages Workerの応答はキャッシュされない（ハマりやすい落とし穴）
- Edge Runtimeのグローバル変数はリクエスト間で保持されない、と思っておく
- 初回アクセスの遅さを許容できるなら、正直Cache Ruleだけでも十分速くなると思います
