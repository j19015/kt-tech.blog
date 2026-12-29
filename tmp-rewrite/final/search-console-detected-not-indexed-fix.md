# 【SEO】Google Search Consoleの「検出 - インデックス未登録」を18記事分解消した全手順

- URL: https://kt-tech.blog/blogs/search-console-detected-not-indexed-fix
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-23
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Next.js, Notion

## この記事でわかること

- Notion の page ID がそのまま URL になっていると、クロールさえされなくなるという話
- Slug 未設定の記事を洗い出して一括で入れる手順
- カテゴリ / タグ / アーカイブに generateMetadata を入れる必要性
- Indexing API は一般のブログ記事では対象外（200 が返っても、受け付けられただけ）

## 前提

Notion を CMS にした Next.js ブログを運用していること。Google Search Console にサイトを登録済みであること。

> <strong>概要</strong>: Google Search Consoleで36ページが「検出 - インデックス未登録」になっていたので調べてみました。Notion の page ID がそのまま URL になっていたのが主な原因で、Slug の一括設定と metadata の追加で解消するまでの記録です。Indexing API での登録リクエストも試しましたが、普通のブログ記事は対象外で効果はありませんでした。

## はじめに

Search Consoleを見たら、68ページが未登録で、登録済みは25ページだけでした。「検出 - インデックス未登録」が36ページもあって、しかもクロールすらされていません（「前回のクロール: 該当なし」）。これにはびっくりしました。

URLを確認すると、`/blogs/328a0ffb73d1813eacd7f8a0ee759f1a` みたいに、Notion の page ID がそのまま URL になっている記事ばっかりでした。

---

## 1. 問題の全体像

Search Consoleのインデックス登録レポートはこんな感じです。

| 指標 | 値 |
| --- | --- |
| インデックス登録済み | 25ページ |
| 未登録 | 68ページ |
| 「検出 - インデックス未登録」 | 36ページ |

URLを見ると、全部 Notion の page ID がそのまま URL になってました。

```text
https://example.com/blogs/328a0ffb73d1813eacd7f8a0ee759f1a
https://example.com/blogs/328a0ffb73d181429677ece0e30e193a
```

Googleからすると「意味のないランダムな文字列のURL」に見えるので、クロールの優先度を下げられていたみたいです。ただ、Google のヘルプでは「検出 - インデックス未登録」は「クロールするとサイトに負荷がかかりそうなので後に回した」状態だと説明されていて、URL の文字列が原因だとは書かれていません。

## 2. 原因: NotionのSlugプロパティが未設定

Notion DBには`Slug`プロパティ（rich_text型）があって、これが記事の URL のスラッグになります。

```typescript
const slug = richTextToPlain(props.Slug?.rich_text || []);
const id = slug || page.id.replace(/-/g, '');
// Slugがなければpage IDがそのままURLになる
```

Slug が空 → `page.id`がサイトマップに載る → クロールが後回しになる → 「検出 - インデックス未登録」という流れだと思います。

## 3. 対策1: Slugの一括設定

### 3.1 未設定記事の洗い出し

```bash
curl -s -X POST \
  "https://api.notion.com/v1/databases/${DATABASE_ID}/query" \
  -H "Authorization: Bearer ${NOTION_API_KEY}" \
  -H "Notion-Version: 2022-06-28" \
  -H "Content-Type: application/json" \
  -d '{"page_size": 100}' | python3 -c "
import json, sys
data = json.load(sys.stdin)
for page in data['results']:
    props = page['properties']
    title = ''.join(
        t['plain_text']
        for t in props.get('Title',{}).get('title',[])
    )
    slug_arr = props.get('Slug',{}).get('rich_text',[])
    slug = ''.join(t['plain_text'] for t in slug_arr)
    if not slug:
        print(f'{page[\"id\"]} | {title}')
"
```

結果、Slug が入っていない記事が <strong>18件</strong> も見つかりました。

### 3.2 Slugの命名規則

| タイトル | Slug |
| --- | --- |
| Cloudflare Pages × Next.js のSSR応答を66倍高速化 | `cloudflare-pages-ssr-66x-speedup` |
| microCMSからNotion APIへCMS完全移行 | `microcms-to-notion-api-migration` |
| Next.js 13→16メジャーアップグレード | `nextjs-13-to-16-upgrade` |

### 3.3 一括設定

```bash
set_slug() {
  local page_id="$1" slug="$2"
  curl -s -o /dev/null -w "%{http_code}" \
    -X PATCH "https://api.notion.com/v1/pages/${page_id}" \
    -H "Authorization: Bearer ${NOTION_API_KEY}" \
    -H "Notion-Version: 2022-06-28" \
    -H "Content-Type: application/json" \
    -d "{\"properties\":{\"Slug\":{\"rich_text\":[{\"text\":{\"content\":\"${slug}\"}}]}}}"
}

set_slug "[page-id-1]" "notion-api-blog-system-nextjs"
set_slug "[page-id-2]" "cloudflare-pages-ssr-66x-speedup"
```

18件全部 HTTP 200 で設定できました。

## 4. 対策2: カテゴリ/タグ/アーカイブにmetadata追加

カテゴリ・タグ・アーカイブページに`generateMetadata()`がありませんでした。title/description は親レイアウトから引き継いでいるだけで、OGP もなかったです。

```typescript
import { Metadata } from 'next';

const siteUrl = process.env.SITE_URL || 'https://example.com';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ categoryId: string; pageId: string }>;
}): Promise<Metadata> {
  const { categoryId, pageId } = await params;
  const category = await getCategoryDetail(
    decodeURIComponent(categoryId)
  ).catch(() => null);
  const name = category?.name
    || decodeURIComponent(categoryId);
  const title = `${name}の記事一覧${
    Number(pageId) > 1 ? ` (${pageId}ページ目)` : ''
  }`;
  const description =
    `${name}に関する技術記事の一覧です。`;
  const url =
    `${siteUrl}/categories/${categoryId}/page/${pageId}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title, description, url, type: 'website',
    },
    twitter: { card: 'summary', title, description },
  };
}
```

タグ・アーカイブも同じように実装しました。

## 5. 対策3: Indexing API でクロールリクエスト（効果なし）

Slug を設定しただけだと、Google が新しい URL に気づくまで時間がかかります。なので Indexing API でこちらからリクエストしてみました。

> **重要**
>
> <strong>先に言っておくと、この対策は効果がありません...。</strong>後から調べて分かったんですが、Google の Indexing API は JobPosting（求人）と BroadcastEvent（ライブ配信）のページ専用で、普通のブログ記事は対象外なんですよね。
>
> たちが悪いことに、対象外の URL を送っても API は HTTP 200 を返してきます。下に出てくる 18 件の HTTP 200 も、リクエストが受け付けられたというだけの意味です。普通に騙されました。
>
> 一般のページで早くクロールさせたいなら、Search Console の「URL 検査」→「インデックス登録をリクエスト」を使います（手動ですが、こっちはちゃんと効果があります）。
>
> 実際に効果があったのは対策 1（Slug 設定）と対策 2（metadata 追加）です。下記の手順は、JobPosting などを扱うサイト向けの参考として一応残しておきます。

### 5.1 認証

GCP のサービスアカウントで JWT を作って、OAuth2 のトークンを取ります。

```python
import json, time, base64, urllib.request
import subprocess, tempfile

with open('/tmp/sc-auth.json') as f:
    sa = json.load(f)

header = base64.urlsafe_b64encode(
    json.dumps({"alg":"RS256","typ":"JWT"}).encode()
).rstrip(b'=')
now = int(time.time())
claims = {
    "iss": sa["client_email"],
    "scope":
      "https://www.googleapis.com/auth/indexing",
    "aud": sa["token_uri"],
    "iat": now, "exp": now + 3600
}
payload = base64.urlsafe_b64encode(
    json.dumps(claims).encode()
).rstrip(b'=')

# opensslで署名
with tempfile.NamedTemporaryFile(
    mode='w', suffix='.pem', delete=False
) as kf:
    kf.write(sa["private_key"])
    key_file = kf.name
sign_input = header + b'.' + payload
result = subprocess.run(
    ['openssl','dgst','-sha256','-sign',key_file],
    input=sign_input, capture_output=True
)
signature = base64.urlsafe_b64encode(
    result.stdout
).rstrip(b'=')
jwt_token = (
    header + b'.' + payload + b'.' + signature
).decode()

data = urllib.parse.urlencode({
    'grant_type':
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    'assertion': jwt_token
}).encode()
req = urllib.request.Request(
    sa["token_uri"], data=data
)
resp = urllib.request.urlopen(req)
access_token = json.loads(
    resp.read()
)['access_token']

# 5.2 で読むので書き出しておく
with open('/tmp/sc-token.txt', 'w') as f:
    f.write(access_token)
```

### 5.2 リクエスト送信

```bash
TOKEN=$(cat /tmp/sc-token.txt)
for slug in \
  "notion-api-blog-system-nextjs" \
  "cloudflare-pages-ssr-66x-speedup" \
  "microcms-to-notion-api-migration"; do
  curl -s -X POST \
    "https://indexing.googleapis.com/v3/\
urlNotifications:publish" \
    -H "Authorization: Bearer ${TOKEN}" \
    -H "Content-Type: application/json" \
    -d "{\"url\":\"https://example.com/blogs/${slug}\",\
\"type\":\"URL_UPDATED\"}"
done
```

18件全部 HTTP 200 で成功しました（上に書いた通り、受け付けられただけですが）。クォータは1日200リクエストです。

## 6. 再発防止

記事を作るときのテンプレートで Slug を必須にして、品質チェックリストにも「Slugが設定されているか」を足しました。

### Tips

- Google は URL に長い ID ではなく読める単語を使うように勧めています。Notion の page ID のままにせず、意味のある Slug は必ず入れておきましょう
- `generateMetadata()`は page.tsx ごとに書く必要があります。layout.tsx から引き継ぐだけだと足りません
- Indexing APIは`URL_UPDATED`と`URL_DELETED`の2種類です。非公開にしたときは`URL_DELETED`を送ります
- Indexing API はあくまでクロールの「リクエスト」で、登録を保証してくれるものではないです
- サービスアカウントの鍵ファイルは、使い終わったら必ず消しましょう。git にコミットするのは絶対ダメです

## 参考リンク

- [Google Indexing API](<https://developers.google.com/search/apis/indexing-api/v3/quickstart>)
- [Search Console ヘルプ](<https://support.google.com/webmasters/answer/7440203>)
- [Next.js Metadata API](<https://nextjs.org/docs/app/api-reference/functions/generate-metadata>)
- [Notion REST API](<https://developers.notion.com/reference/patch-page>)

## まとめ

Notion の page ID がそのまま URL になっていて、Googleにクロールの優先度を下げられていたみたいです。やったことは下記です。

- 18記事に意味のある Slug をまとめて設定した
- カテゴリ/タグ/アーカイブに`generateMetadata()`を追加した
- Indexing API でクロールをリクエストした（普通のページは対象外で効果なし）
- 再発防止に、記事のテンプレートで Slug を必須にした

早くクロールしてほしいときは、Search Console の URL 検査から手動でリクエストするのが確実です。
