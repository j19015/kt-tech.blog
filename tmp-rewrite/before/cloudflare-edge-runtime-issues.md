# 【トラブルシューティング】Cloudflare Pages → Workers 移行で遭遇したEdge Runtime問題集

- URL: https://kt-tech.blog/blogs/cloudflare-edge-runtime-issues
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Cloudflare, Next.js

## この記事でわかること

- Edge Runtime で crypto / stream に依存したパッケージが落ちる問題と、それぞれの代替手段
- highlight.js は実は Edge 互換で、cheerio の巻き添えだったという誤診の話
- Workers 無料プランの CPU 10ms 制限で Next.js の SSR が動かないこと
- ビルド時の環境変数と Worker のランタイム環境変数は別物だということ

## 前提

Cloudflare Pages / Workers に Next.js をデプロイしようとしていること。Edge Runtime と Node.js ランタイムの違いを知っていると読みやすいです。

> <strong>概要</strong>: Cloudflare PagesからWorkersに移行するときにぶつかったEdge Runtime関連の問題と解決策をまとめました。cryptoモジュール問題、ライブラリ互換性、CPU制限、503エラーとか、実際に踏んだ地雷とその避け方を残しておきます。

## はじめに

microCMS から Notion API に移行するついでに、デプロイ先も Cloudflare Pages から Workers に変えました。`@cloudflare/next-on-pages` の Edge Runtime の制約だと Notion API クライアントみたいな Node.js 依存のパッケージが動かなくて、最終的には OpenNext（`@opennextjs/cloudflare`）で解決したんですが、そこに行き着くまでに色々な問題を踏みました...。それぞれの原因と解決策を、踏んだ順に書いていきます。

---

## 1. crypto モジュール問題

### 症状

```text
Error: Module not found: Can't resolve 'crypto'
```

`@notionhq/client`（Notion公式SDK）がNode.jsの`crypto`モジュールに依存していて、Edge Runtimeだとビルドエラーになりました。

### 原因

Cloudflare Pages（Edge Runtime）では、Node.jsのビルトインモジュール（`crypto`, `fs`, `path`とか）が使えません。で、`@notionhq/client`は内部でリクエスト署名にcryptoを使っているみたいです。

### 解決策: Notion REST APIを直接fetchで呼び出し

なので一旦SDKを使うのはやめて、Notion REST APIを直接fetchで呼ぶ形に変えました。

```typescript
// libs/notion.ts — SDK不使用版
const NOTION_API_BASE = 'https://api.notion.com/v1';
const headers = {
  'Authorization': `Bearer ${process.env.NOTION_TOKEN}`,
  'Notion-Version': '2022-06-28',
  'Content-Type': 'application/json',
};

export async function queryDatabase(databaseId: string, filter?: any) {
  const response = await fetch(`${NOTION_API_BASE}/databases/${databaseId}/query`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ filter }),
  });
  return response.json();
}
```

> **ポイント**
>
> 最終的に OpenNext に移したので、SDK を使う形に戻しました。この方法は、Edge Runtime で動かさないといけない場合の回避策という感じです。

## 2. zenn-markdown-html の crypto依存

### 症状

```text
Module not found: Can't resolve 'crypto'
  at node_modules/zenn-markdown-html/...
```

ブログのMarkdownレンダリングに使っていた`zenn-markdown-html`も、Node.jsのcryptoに依存していました。

### 原因

`zenn-markdown-html`は内部でMarkdownのハッシュ生成やKaTeX処理にcryptoモジュールを使っているみたいです。

### 解決策: markdown-itに置換

`zenn-markdown-html`を`markdown-it`に置き換えました。markdown-itはブラウザでも動くので、Edge Runtimeでも普通に動きます。

```typescript
// Before
import markdownToHtml from 'zenn-markdown-html';
const html = markdownToHtml(body);

// After
import MarkdownIt from 'markdown-it';
const md = new MarkdownIt({
  html: true,
  highlight: (str, lang) => {
    // highlight.jsでシンタックスハイライト
  },
});
const html = md.render(body);
```

## 3. cheerio の Node.js依存

### 症状

```text
Module not found: Can't resolve 'stream'
  at node_modules/cheerio/...
```

目次生成やリンクカード作成に使っていた`cheerio`は、Node.jsの`stream`モジュールに依存していました。

### 原因

cheerioはhtmlparser2がベースになっていて、Node.jsのstreamモジュールに依存しています。なのでEdge Runtimeでは使えません。

### 解決策: 正規表現ベースのHTML操作に書き換え

```typescript
// Before: cheerioでの目次生成
import cheerio from 'cheerio';
const $ = cheerio.load(html);
const headings = $('h2, h3').map((_, el) => ({
  id: $(el).attr('id'),
  text: $(el).text(),
  level: parseInt(el.tagName[1]),
})).get();

// After: 正規表現での目次生成
function extractHeadings(html: string) {
  const regex = /<h([23])[^>]*id="([^"]*)">([^<]*)<\/h[23]>/g;
  const headings = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    headings.push({
      level: parseInt(match[1]),
      id: match[2],
      text: match[3],
    });
  }
  return headings;
}
```

## 4. highlight.js は実はEdgeでも動いた

### 当初の認識（間違い）

最初は、highlight.jsもEdge Runtimeで動かないと思い込んでいました。

### 実際の原因

実はhighlight.js自体はEdge Runtimeでも動きます。問題だったのはcheerio経由で使っていたことで、cheerioがNode.js依存だったせいで巻き添えでエラーになっていただけでした。

### 解決策: markdown-itのhighlightオプションで直接使用

```typescript
import hljs from 'highlight.js';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({
  html: true,
  highlight: (str: string, lang: string) => {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="hljs"><code>${hljs.highlight(str, { language: lang }).value}</code></pre>`;
      } catch (__) {}
    }
    return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
  },
});
```

cheerioを外したら、highlight.jsは普通に動くようになりました。(highlight.js、疑ってごめん)

## 5. Workers CPU制限 Error 1102

### 症状

```text
Error 1102: Worker exceeded CPU time limit
```

デプロイしたら、全ページで1102エラーが返ってきました。

### 原因

Cloudflare Workersの無料プランは、CPU時間の制限が<strong>10ms</strong>です。Next.jsのSSRは普通50ms〜200msくらいCPU時間を使うので、無料プランだとそもそも動かないんですよね。

### 解決策: &#36;5/月の有料プランにアップグレード

```bash
# Cloudflareダッシュボード → Workers & Pages → Plans
# Workers Paid ($5/month) にアップグレード
```

有料プランだとCPU時間が<strong>30秒</strong>まで伸びるので、Next.jsのSSRも問題なく動きます。

## 6. 503エラー大量発生

### 症状

有料プランに上げたあとも、全ページで503エラーが返ってきました...。Workerのログには下記のエラーが出ていました。

```text
Error: Environment variable NOTION_TOKEN is not set
```

### 原因

単純にWorker Secretsを設定していませんでした。笑 GitHub Actionsの`secrets`はビルド時にしか効かなくて、ランタイムのWorkerには渡らないんですよね。Workerが実行時に読む環境変数は、<strong>Worker Secrets</strong>として別に設定しておく必要があります。

### 解決策: wrangler secret putで環境変数をWorkerに直接設定

```bash
# Worker Secrets に必要な環境変数を設定
# 引数なしで実行すると入力を求められるので、そこに貼る
npx wrangler secret put NOTION_TOKEN
npx wrangler secret put NOTION_DATABASE_ID
npx wrangler secret put SITE_URL
```

> **注意**
>
> `echo "トークン" | wrangler secret put ...` みたいに書くと、<strong>シェルの履歴にトークンがそのまま残っちゃいます</strong>。上みたいに引数なしで実行してプロンプトに貼るか、ファイルからリダイレクトしましょう。

### wrangler.toml vs Worker Secrets

| 設定方法 | 用途 | セキュリティ |
| --- | --- | --- |
| wrangler.toml [vars] | 公開して良い設定値 | Gitにコミットされる |
| wrangler secret put | APIキー等のシークレット | 暗号化して保存 |
| GitHub Actions secrets | ビルド時の環境変数 | ビルド時のみ有効 |

---

## Tips

> **Tips**
>
> OpenNext（`@opennextjs/cloudflare`）を使えば Node.js 互換モードで動くので、Edge Runtime の制約からは解放されます。正直、<strong>最初から OpenNext にしておけば問題 1〜4 は起きなかった</strong>です...

> **Tips**
>
> Edge Runtime で動くかどうかは、実際にビルドしてみるのが一番確実です。<strong>直接の依存だけじゃなく、その先の間接依存に Node.js モジュールが潜んでいる</strong>ことが結構あります

> **Tips**
>
> Workers の CPU 制限のエラーは、ローカルの `wrangler dev` だと再現しません。本番環境でもちゃんと確認しておきましょう

> **Tips**
>
> 503 エラーが出たら、とりあえず `wrangler tail` でリアルタイムのログを見るのがおすすめです。<strong>環境変数の設定漏れ</strong>が原因なことが多いです

## 参考リンク

- [Cloudflare Workers: 制限](<https://developers.cloudflare.com/workers/platform/limits/>)
- [OpenNext Cloudflare](<https://opennext.js.org/cloudflare>)
- [Next.js アプリを OpenNext で Cloudflare Workers にデプロイする（別記事）](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>)
- [microCMSからNotion APIへブログCMSを完全移行する（別記事）](<https://kt-tech.blog/blogs/microcms-to-notion-api-migration>)

## まとめ

- Cloudflare PagesのEdge Runtimeの制約は、<strong>Node.js依存のパッケージを多用するプロジェクトだと結構きつい</strong>
- crypto依存は@notionhq/clientだけじゃなく、zenn-markdown-htmlとかの間接依存にも潜んでいる
- <strong>cheerioの代替は正規表現</strong>、<strong>zenn-markdown-htmlの代替はmarkdown-it</strong>で対応できる
- highlight.jsはEdgeでも動く。cheerioとの組み合わせが悪かっただけ
- Workers無料プランの<strong>CPU 10ms制限</strong>はNext.jsには足りない。<strong>&#36;5/月の有料プラン</strong>がほぼ必須
- 503エラーが出たら、まず<strong>Worker Secretsの設定忘れ</strong>を疑う。ビルド時とランタイムの環境変数は別物
