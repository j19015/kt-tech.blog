/**
 * 記事の OGP 画像（1200×630）の HTML（#778）。
 *
 * アイキャッチを背景に敷き、暗い幕を重ねて、白い文字で記事タイトルを載せる。
 * 見た目を変えたら TEMPLATE_VERSION を上げる。上げると次のデプロイで全記事の画像を作り直す。
 *
 * サイト名は左上に置く。X は画像の左下にページのタイトルを重ねて出すので、下の端は空けておく。
 */
export const TEMPLATE_VERSION = 1;

export const WIDTH = 1200;
export const HEIGHT = 630;

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 改行の位置を整える。
 * - 「全体像」「ソケット」のような漢字やカタカナの続きは、途中で折り返さない
 * - 「webpack.cache.PackFileCacheStrategy」のような長い英字は、記号のあとと大文字の前で折り返す
 */
export function titleHtml(text) {
  return text
    .split(/([\p{Script=Han}々]{2,8}|[ァ-ヴー]{2,14}|[\w./:@-]{17,})/u)
    .map((part, i) => {
      if (i % 2 === 0) return escapeHtml(part);
      if (!/^[\w./:@-]+$/.test(part)) return `<span class="keep">${part}</span>`;
      return escapeHtml(part.replace(/([./:@_-])(?=\w)|([a-z0-9])(?=[A-Z])/g, '$1$2\u200b'));
    })
    .join('');
}

/** 「主題 — 補足」の形のタイトルは、主題を大きく、補足を小さく出す */
export function splitTitle(title) {
  const at = title.search(/\s[—–]\s/);
  if (at <= 0) return { main: title, sub: '' };
  return { main: title.slice(0, at).trim(), sub: title.slice(at + 3).trim() };
}

/**
 * @param {{ title: string, eyecatch: string, assetBase?: string }} input
 *   assetBase: フォントの CSS と public/ を配っている場所
 */
export function renderCard({ title, eyecatch, assetBase = '' }) {
  const { main, sub } = splitTitle(title);
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="${assetBase}/noto-sans-jp.css">
<style>
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #0f172a; }
  .card {
    position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden;
    padding: 56px 80px 84px; display: flex; flex-direction: column;
    font-family: 'Noto Sans JP', sans-serif; color: #fff;
  }
  .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  /* 白いアイキャッチの上でも、白い文字とのコントラスト比が 4.5 を下回らない濃さにする */
  .veil {
    position: absolute; inset: 0;
    background: linear-gradient(90deg, rgba(15, 23, 42, .86) 0%, rgba(15, 23, 42, .80) 60%, rgba(15, 23, 42, .66) 100%);
  }
  .site { position: relative; display: flex; align-items: center; gap: 18px; font-size: 32px; font-weight: 700; }
  .site img { width: 60px; height: 60px; border-radius: 50%; }
  .body { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; }
  .main, .sub {
    word-break: auto-phrase; overflow-wrap: anywhere; text-wrap: balance;
    line-break: strict; text-spacing-trim: trim-start;
  }
  .keep { white-space: nowrap; }
  .main { font-weight: 800; line-height: 1.36; }
  .sub { margin-top: 22px; font-weight: 500; line-height: 1.5; color: #dbe4f0; }
  .sub:empty { display: none; }
</style>
</head>
<body>
<div class="card">
  <img class="bg" src="${escapeHtml(eyecatch)}" alt="">
  <div class="veil"></div>
  <div class="site"><img src="${assetBase}/images/meow_koki.webp" alt=""><span>kt-tech.blog</span></div>
  <div class="body"><div class="main">${titleHtml(main)}</div><div class="sub">${titleHtml(sub)}</div></div>
</div>
<script>
  // 入る中でいちばん大きい文字にする。主題は4行、補足は3行まで。
  // 上のサイト名とくっつかないよう、48px の余白を残す。
  // いちばん小さい文字でも入らない長さなら、あふれた行を省略記号にする
  window.cardReady = (async () => {
    const body = document.querySelector('.body');
    const main = document.querySelector('.main');
    const sub = document.querySelector('.sub');
    await Promise.all([...document.images].map((img) => img.decode()));
    // 使う文字のフォントを先に読む。読み終わる前に測ると、幅が変わって行数がずれる
    const text = document.querySelector('.card').textContent;
    await Promise.all([500, 700, 800].map((w) => document.fonts.load(w + " 40px 'Noto Sans JP'", text)));
    await document.fonts.ready;
    if (![...document.fonts].some((f) => f.status === 'loaded')) throw new Error('フォントを読めなかった');
    const lines = (el) => (el.textContent ? Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight)) : 0);
    const fits = () => main.offsetHeight + (sub.textContent ? sub.offsetHeight + 22 : 0) <= body.clientHeight - 48;
    for (let size = 72; size >= 40; size -= 4) {
      main.style.fontSize = size + 'px';
      sub.style.fontSize = Math.max(28, Math.round(size * 0.52)) + 'px';
      if (fits() && lines(main) <= 4 && lines(sub) <= 3) return { size, clamped: false };
    }
    for (const [el, max] of [[main, 4], [sub, 2]]) {
      el.style.cssText += ';display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;-webkit-line-clamp:' + max;
    }
    return { size: 40, clamped: true };
  })();
  // worker/ogImages.js が使う Browser Run は、この目印が付くまで撮るのを待つ。失敗したときは付けない
  window.cardReady.then(() => { document.documentElement.dataset.card = 'ready'; }, () => {});
</script>
</body>
</html>`;
}
