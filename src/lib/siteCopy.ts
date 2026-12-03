/**
 * サイトの打ち出しの文言（#592）。
 *
 * トップのヒーローの見出しは Koki さんが3案から選んだもの（2026-12-02）。
 * 以前は <title>・description・フッター・OG 画像・RSS が「技術と創造性が交わる場所」や
 * 「React, Next.js, TypeScript, AWS…」のままで、ヒーローと実際の記事に合っていなかった。
 * 文言を変えるときは、ここだけを直す。public/manifest.json は静的ファイルなので手で合わせる。
 */
export const SITE_NAME = 'kt-tech.blog';

/** ヒーローの見出し。<title> の後半と OG 画像にも使う */
export const SITE_TAGLINE = 'Web開発と開発環境づくりの実践ログ';

/** ヒーローの説明文。meta description にも使う */
export const SITE_DESCRIPTION =
  'Web開発（TypeScript・React・Next.js）、Cloudflare、AI・LLM、ターミナルや macOS の開発環境づくりなど、実際に手を動かして試したことを、手順とハマりどころまで書いています。';

/** トップと全ページ共通の <title> */
export const SITE_TITLE = `${SITE_NAME} - ${SITE_TAGLINE}`;

/** 著者の肩書き */
export const AUTHOR_ROLE = 'フルスタックエンジニア';

/** 記事末の著者カードに添える、書いている分野 */
export const AUTHOR_TOPICS = 'Web開発・Cloudflare・開発環境づくり';

/**
 * 仕事の相談を受けるフォームの URL（#592）。
 *
 * Koki さんが Google フォームを作ったら、ここに URL を入れる。
 * 空のあいだは、About と /contact の窓口は X だけになる。
 * 入れると、About の「お仕事のご相談」と /contact の先頭にフォームへのリンクが出る。
 */
export const CONTACT_FORM_URL: string = '';
