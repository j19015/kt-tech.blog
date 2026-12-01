import type { Blog } from '../../libs/notion';

/**
 * トップの「よく読まれている記事」に出す記事の slug（多い順）。
 *
 * 以前のトップは日付順の一覧しかなく、検索で一番読まれている記事ほど
 * 新着に押し出されてトップから消えていた（#593）。
 * 初めて来た人が「まず何を読めばいいか」「この人は何に詳しいか」を判断できるよう、
 * 実際によく読まれている記事を固定で出す。
 *
 * 出どころ: Search Console の過去3か月（2026-08-28〜11-27）のページ別クリック数。
 *   1. terminal-multiplexer-for-coding-agents        549 クリック
 *   2. claude-code-per-project-account-config-dir     274 クリック
 *   3. claude-code-remote-control-reliability-update  189 クリック
 *   4. wsl-devbox-4-orca  連載「自宅WSL開発機」の入口として伸びている（#595）
 *
 * 月に1回くらい Search Console を見て入れ替える。
 * 将来は Notion に `Featured` のようなプロパティを足して、記事側で選べるようにしてもよい。
 * 非公開になった記事や slug を変えた記事は、一覧に見つからないので自動で出なくなる。
 */
export const POPULAR_SLUGS = [
  'terminal-multiplexer-for-coding-agents',
  'claude-code-per-project-account-config-dir',
  'claude-code-remote-control-reliability-update',
  'wsl-devbox-4-orca',
] as const;

/** 公開中の記事一覧から、POPULAR_SLUGS の順に記事を拾う */
export const pickPopular = (blogs: Blog[]): Blog[] => {
  const byId = new Map(blogs.map((b) => [b.id, b]));
  return POPULAR_SLUGS.map((slug) => byId.get(slug)).filter((b): b is Blog => Boolean(b));
};
