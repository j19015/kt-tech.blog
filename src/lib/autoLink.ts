/**
 * Notion が誤って付けた自動リンクを見分ける（#780）。
 *
 * `.md` や `.sh` は実在するドメインの末尾でもあるので、本文に「SKILL.md」と書くと、
 * Notion が `http://skill.md/` へのリンクにすることがある。押した読者は無関係なサイトへ飛ぶ。
 * リンクの情報は Notion の本文に入っていて、markdown-it の linkify の設定では防げない。
 *
 * scripts/auto-link.test.mjs が Node で直接読み込むので、ほかのファイルを import しないこと。
 */

/**
 * 記事に出てくるファイルの拡張子のうち、ドメインの末尾としても使われるもの。
 * `.so`（notion.so）や `.cc`（arduino.cc）は、サイト名として書くことのほうが多いので入れない。
 */
const FILE_NAME = /^[\w.-]+\.(?:md|sh|py|rs|tf|zip|mov|properties)$/i;

/** `console.group` や `console.info` も、末尾が実在するドメインと同じなのでリンクになる */
const CONSOLE_METHOD = /^console\.[a-z]+$/i;

/**
 * ファイル名と同じ形をしたサイト。サブドメインも含めてリンクを残す。
 * lib.rs は Rust のファイル名として書くことのほうが多いので入れない。
 */
const REAL_SITES = [
  'obsidian.md',
  'astral.sh',
  'brew.sh',
  'bun.sh',
  'nvm.sh',
  'volta.sh',
  'docs.rs',
  'starship.rs',
];

/**
 * リンクの文字がファイル名などで、リンク先がそれと同じ名前のドメインなら true。
 *
 * Notion の自動リンクは `http://` で始まる。書き手が自分で付けたリンクは
 * たいてい `https://` なので、`http://` のリンクだけを対象にする。
 */
export function isAccidentalAutoLink(text: string, href: string): boolean {
  if (!FILE_NAME.test(text) && !CONSOLE_METHOD.test(text)) return false;

  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  const host = text.toLowerCase();
  if (url.protocol !== 'http:' || url.host !== host) return false;
  if (url.pathname !== '/' || url.search || url.hash) return false;

  return !REAL_SITES.some((site) => host === site || host.endsWith(`.${site}`));
}
