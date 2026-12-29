# 【自動化】Gemini Imagen APIでブログのeyecatch画像を自動生成してR2にアップロードする

- URL: https://kt-tech.blog/blogs/gemini-imagen-eyecatch-auto-generate
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Cloudflare, 自動化, Notion

## この記事でわかること

- Imagen 4 Fast でカテゴリ別に統一感のある幾何学画像を生成するプロンプト設計
- 生成 → R2 アップロード → Notion プロパティ更新までを繋ぐパイプライン
- 画像にテキストを入れさせないための書き方と、レート制限への対応
- そして、毎回生成するのをやめて使い回しに切り替えた理由

## 前提

Google Cloud の有料プラン（Imagen API は無料プランでは使えません）、Gemini API キー、Cloudflare R2 バケット、Node.js 18 以上。

> <strong>概要</strong>: Google Gemini の Imagen 4 Fast APIを使って、ブログ記事のeyecatch画像をカテゴリ別に自動生成して、Cloudflare R2へのアップロード、Notionのプロパティ更新までを自動でやる仕組みを作りました。

## はじめに

技術ブログの記事にeyecatch画像を毎回手で用意するのは、正直めんどくさいです。Gemini Imagen 4 APIを使えば記事のカテゴリに合わせた幾何学デザインの画像を自動で作れるので、生成した画像をCloudflare R2にアップロードして、NotionのEyecatchプロパティまで自動で更新するようにしてみました。

---

## 1. Gemini Imagen APIのセットアップ

### Google Cloudの準備

1. Google Cloud Consoleでプロジェクト作成
1. Generative Language API を有効化
1. <strong>無料トライアル→有料プランにアップグレード</strong>（Imagen APIは有料プラン必須）
1. APIキーを発行

### 利用可能なモデル

| モデル | 特徴 |
| --- | --- |
| imagen-4.0-generate-001 | 高品質、低速 |
| imagen-4.0-fast-generate-001 | 高速、十分な品質 |
| imagen-4.0-ultra-generate-001 | 最高品質 |
| gemini-2.5-flash-image (Nano Banana) | テキスト描画が得意 |

今回は<strong>imagen-4.0-fast-generate-001</strong>にしました。

> **注意**
>
> <strong>Imagen 4 の3モデルは、2026年8月に提供が終わりました。</strong>下記のコードのモデル名のままでは動きません。公式ドキュメントでは、代わりに Nano Banana（`gemini-3.1-flash-image` など）を使うように案内されています。呼び出すメソッドが `generateContent` になって、レスポンスの形も変わるので、3 のコードはそのままだと使えません。

## 2. プロンプト設計

### 画像にテキストを入れさせない指定

画像生成AIに頼むと、なぜか画像にテキストが入ってくるんですよね...。なので下記のように、文字は一切入れないでくれとプロンプトに書いています。

```text
Absolutely no text, no words, no letters, no labels, no numbers, no characters.
Pure visual abstract art only.
```

### カテゴリ別カラーパレット

記事のカテゴリごとに色味を変えて、ブログ全体で統一感を出しています。

```javascript
const CATEGORY_COLORS = {
  'トラブルシューティング': 'warm orange, burnt sienna, cream, dark brown. Beige background.',
  '設定・環境構築': 'deep navy blue, steel blue, lavender, soft peach. Navy blue background.',
  '実装': 'emerald green, teal, sage, dark forest green. Soft mint background.',
  '設計': 'deep indigo, slate blue, dusty rose, warm taupe. Light gray background.',
  '学習メモ': 'golden yellow, amber, warm brown, mustard. Cream background.',
  '技術': 'cool gray, steel blue, ice blue, charcoal. Light silver background.',
};
```

### 共通スタイル

絵柄は「円と弧が重なるマット紙風の幾何学構成」で揃えました。

```text
Abstract geometric composition with overlapping translucent circles,
arcs and curved shapes. Matte paper-like texture. Flat design,
minimal, modern. 16:9.
```

## 3. 画像生成の実装

```javascript
function callImagen(prompt) {
  return new Promise((resolve, reject) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-fast-generate-001:predict?key=${API_KEY}`;
    const body = JSON.stringify({
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: '16:9' },
    });
    // HTTPS POSTリクエスト
    // レスポンスのpredictions[0].bytesBase64Encodedがbase64画像データ
  });
}
```

### レスポンス構造

```json
{
  "predictions": [{
    "bytesBase64Encoded": "iVBORw0KGgo...",
    "mimeType": "image/png"
  }]
}
```

## 4. R2へのアップロード

Cloudflare R2はS3互換のAPIなので、AWS SDKがそのまま使えます。地味に便利です。

```javascript
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY,
    secretAccessKey: process.env.R2_SECRET_KEY,
  },
});

async function uploadToR2(buffer, filename) {
  const key = `images/eyecatch/${filename}`;
  await s3.send(new PutObjectCommand({
    Bucket: 'microcms-image',
    Key: key,
    Body: buffer,
    ContentType: 'image/png',
  }));
  return `${BUCKET_URL}/${key}`;
}
```

## 5. Notion更新

アップロードした画像のURLを、NotionのEyecatchプロパティとカバー画像にセットします。

```javascript
async function updateNotionEyecatch(pageId, imageUrl) {
  await notion.pages.update({
    page_id: pageId,
    properties: {
      Eyecatch: { url: imageUrl },
    },
    cover: {
      type: 'external',
      external: { url: imageUrl },
    },
  });
}
```

## 6. レート制限対策

Imagen 4 Fastは<strong>1分あたり約5リクエスト</strong>の制限があります。48記事をまとめて生成するときは、15秒間隔で回しました。

```javascript
// 各記事の処理後に15秒待機
await new Promise(r => setTimeout(r, 15000));
```

全48記事で約12分でした。`--dry-run`オプションで事前に対象を確認できるようにしておくと安心です。

---

## Tips

> **Tips**
>
> Imagen API は無料プランだと使えません。Google Cloud の有料プランへのアップグレードが必須です（無料トライアルのクレジットは使えます）

> **Tips**
>
> 「No text」をプロンプトに入れても、普通にテキストが入ってくることがあります。「Pure visual abstract art only」を足すとだいぶマシになります

> **Tips**
>
> 同じプロンプトでも毎回違う画像が出てきます。気に入らなかったら個別に作り直せばOKです

> **Tips**
>
> R2 のパブリック URL は `pub-{hash}.r2.dev` の形です。カスタムドメインも設定できます

> **メモ**
>
> <strong>後日談：結局、毎回生成するのはやめました。</strong>ちゃんと動くんですが、Imagen 4 Fast は 1 枚 0.02 ドル（数円）とはいえお金がかかるので、記事を書くたびに回すのはちょっと割に合わないなと...。今はカテゴリごとに作った幾何学画像を使い回していて、API を使うのは一括で基本パターンを揃えるときだけです。もともとブログ全体で統一感を出したくて始めたことなので、同じ絵柄が並んでも別に困らないかなと判断しました。

## 参考リンク

- [Gemini API: Imagen](<https://ai.google.dev/gemini-api/docs/imagen>)
- [Cloudflare R2 ドキュメント](<https://developers.cloudflare.com/r2/>)
- [AWS SDK for JavaScript v3](<https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/>)
- [eyecatch画像の一括WebP変換で31MB削減した方法（別記事）](<https://kt-tech.blog/blogs/eyecatch-webp-batch-convert>)

## まとめ

- Imagen 4 Fastで、eyecatchには十分な品質の画像が自動で作れる
- カテゴリ別カラーパレットでブログ全体に統一感を出せる
- テキストなしの幾何学デザインが一番安定する
- R2へのアップロードとNotion APIの更新まで繋げば、手作業なしで回せる（ただしコストには注意。後日談参照）
- レート制限は15秒間隔にすれば回避できる
