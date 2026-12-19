import type { Blog } from '../../libs/notion';

/**
 * トップの「よく読まれている記事」に出す記事の slug（多い順）。
 *
 * 以前のトップは日付順の一覧しかなく、検索で一番読まれている記事ほど
 * 新着に押し出されてトップから消えていた（#593）。
 * 初めて来た人が「まず何を読めばいいか」「この人は何に詳しいか」を判断できるよう、
 * 実際によく読まれている記事を固定で出す。
 *
 * 出どころ: Cloudflare Web Analytics の直近28日（2026-11-21〜12-18）で、
 * 参照元が Google のページビューが多い順（#764）。
 *   1. wsl-devbox-4-orca                           約70
 *   2. herdr-app-mod-file-preview                  約70
 *   3. terminal-multiplexer-for-coding-agents      約60
 *   4. claude-code-per-project-account-config-dir  約50
 * 12/10〜16 の Search Console のクリック上位も、Orca の WSL と herdr の記事だった。
 * 全体のページビューで数えると、この一覧から飛ぶ人も入って今の並びが有利になるので、
 * 検索から来た人だけで数えている。About には上の3本が出る。
 *
 * 前回（#593）は Search Console の 2026-08-28〜11-27 のクリック数で決めた。
 *
 * 月に1回くらい Search Console か Cloudflare Web Analytics を見て入れ替える。
 * 将来は Notion に `Featured` のようなプロパティを足して、記事側で選べるようにしてもよい。
 * 非公開になった記事や slug を変えた記事は、一覧に見つからないので自動で出なくなる。
 */
export const POPULAR_SLUGS = [
  'wsl-devbox-4-orca',
  'herdr-app-mod-file-preview',
  'terminal-multiplexer-for-coding-agents',
  'claude-code-per-project-account-config-dir',
] as const;

/** 公開中の記事一覧から、POPULAR_SLUGS の順に記事を拾う */
export const pickPopular = (blogs: Blog[]): Blog[] => {
  const byId = new Map(blogs.map((b) => [b.id, b]));
  return POPULAR_SLUGS.map((slug) => byId.get(slug)).filter((b): b is Blog => Boolean(b));
};
