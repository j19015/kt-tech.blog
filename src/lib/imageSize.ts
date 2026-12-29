/**
 * 記事本文の画像に width / height を付ける（#450）。
 *
 * 大きさが分からない画像は、読み込みが終わるまで高さが 0 になる。画像が出たときに下の文章が
 * 押し下げられ、読んでいる場所がずれる（CLS）。width と height があれば、ブラウザは縦横比から
 * 場所を先に空ける。表示する幅は今までどおり CSS（styles/markdown.css の .znc img）が決める。
 *
 * 大きさは Notion の API からは取れない。デプロイのたびに scripts/generate-image-sizes.mjs が
 * 画像を開いて測り、src/generated/image-sizes.json に書く。リポジトリにあるファイルは空の {}。
 * 一覧に無い画像（まだデプロイしていない新しい記事や、測れなかった画像）には何も付けない。
 * 見当で付けると、比率が違ったときにかえってずれるため。
 *
 * scripts/ の生成とテストが Node で直接読み込むので、ほかのファイルを import しないこと。
 */
export type ImageSizes = Record<string, number[] | undefined>;

const NOTION_IMAGE_PATH = /^\/api\/notion-image\/([0-9a-f-]{32,36})(?:[?#]|$)/i;

/** Notion に置いた画像は URL が毎回変わるので、ブロックの ID を見出しにする */
export function notionImageKey(blockId: string): string {
  return `notion:${blockId.replace(/-/g, '').toLowerCase()}`;
}

/**
 * 外部の画像（R2 など）は URL を見出しにする。
 * markdown-it は日本語などを % に置き換えて出力するので、URL として読み直して書き方をそろえる
 */
export function externalImageKey(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

function keyOfSrc(src: string): string {
  const notion = src.match(NOTION_IMAGE_PATH);
  return notion ? notionImageKey(notion[1]) : externalImageKey(src.replace(/&amp;/g, '&'));
}

/** HTML の中の <img> のうち、大きさが分かるものに width と height を足す */
export function addImageSizes(html: string, sizes: ImageSizes): string {
  return html.replace(/<img\b[^>]*>/g, (tag) => {
    if (/\s(?:width|height)=/.test(tag)) return tag;
    const src = tag.match(/\ssrc="([^"]*)"/)?.[1];
    const [width, height] = (src && sizes[keyOfSrc(src)]) || [];
    if (!width || !height) return tag;
    return tag.replace('<img', `<img width="${width}" height="${height}"`);
  });
}
