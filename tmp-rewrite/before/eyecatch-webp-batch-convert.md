# 【自動化】eyecatch画像の一括WebP変換で31MB削減した方法

- URL: https://kt-tech.blog/blogs/eyecatch-webp-batch-convert
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-21
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, Cloudflare, 自動化

## この記事でわかること

- 既存の PNG を再生成せずに WebP に変換するバッチ処理の流れ
- sharp での変換と、R2 への再アップロード、Notion の URL 更新までを繋ぐスクリプト
- 実際の削減率（55 枚で 31MB、個別に 89〜96%）
- 万一のときに戻せるようにしておく手順

## 前提

Node.js でスクリプトを実行できること。画像を R2（または S3 互換ストレージ）に置いていること。

> <strong>概要</strong>: ブログ55記事分のeyecatch画像をPNG→WebPに一括変換したら、合計31MBも減りました。sharpでの変換から、R2への再アップロード、NotionのURLの自動更新までのスクリプトを載せておきます。

## はじめに

eyecatch画像はGemini APIで自動生成してR2に置いていたんですが、全部PNGなのでサイズが結構大きかったんですよね。なので作り直さずに、今ある画像をそのままWebPに変換したいなと思った次第です。

## 1. スクリプトの流れ

1. Notion APIで全記事のEyecatch URLを取得
1. PNGのURLをフィルタ
1. R2からPNGをダウンロード
1. sharpでWebPに変換（quality: 85）
1. WebPをR2にアップロード
1. NotionのEyecatchとカバー画像を更新

## 2. 変換コード

```javascript
import sharp from 'sharp';

async function uploadToR2(buffer, filename) {
  const webpBuffer = await sharp(buffer)
    .webp({ quality: 85 })
    .toBuffer();
  const webpFilename = filename.replace(/\.png$/, '.webp');
  // R2にアップロード...
}
```

## 3. 実行結果

55枚全部成功して、<strong>31.41MB削減</strong>できました！

個別の削減率は下記です。

- 595KB → 27KB（96%削減）
- 662KB → 57KB（91%削減）
- 706KB → 78KB（89%削減）

平均で90%以上減っていて、これはびっくりしました。

## Tips

> **Tips**
>
> `sharp` は devDependencies で OK です。スクリプトでしか使わないので、ビルドには影響しません

> **Tips**
>
> `quality: 85` でも見た目の差はほぼ無いのに、サイズはめちゃくちゃ減ります。幾何学模様みたいな<strong>平坦な画像ほど効くみたいです</strong>

> **Tips**
>
> 既存の PNG は消さずに、WebP を<strong>追加する形</strong>にしておくと、URL を戻すだけでロールバックできます。ストレージは安いので、消すのは落ち着いてからで十分だと思います

> **注意**
>
> <strong>Notion の URL を書き換える前に、WebP がちゃんと取得できるか確かめてください。</strong>アップロードに失敗しているのに気づかず URL だけ先に差し替えると、<strong>全記事のアイキャッチが一斉に壊れます</strong>(想像するだけで怖い)。

## 参考リンク

- [sharp Documentation](<https://sharp.pixelplumbing.com/>)
- [Cloudflare R2](<https://developers.cloudflare.com/r2/>)
- [Gemini Imagen APIでeyecatch画像を自動生成する（別記事）](<https://kt-tech.blog/blogs/gemini-imagen-eyecatch-auto-generate>)

## まとめ

- PNG→WebPにするだけで90%以上もサイズが減りました
- sharp + R2 + Notion APIを組み合わせれば全部自動でできます
- ちなみに新しい記事は、生成した時点で自動でWebPに変換されるようにしています
