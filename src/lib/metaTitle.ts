/**
 * 検索結果と OGP に出す記事タイトル。
 *
 * scripts/generate-og-images.mjs（Node）からも読むので、ほかのファイルを import せず、
 * 型を消すだけで動く書き方にしておくこと。
 *
 * 検索結果のタイトルは日本語で30文字ほどで切られる。「【設定・環境構築】Gemma 4 を Ollama で…」の
 * ように、その先頭をカテゴリ名が9文字前後占め、検索語に当たる部分が省略記号の向こうへ押し出されていた。
 * カテゴリは記事ページにチップとして別に出しているので、ここでは落とす。
 *
 * ただし落とすのは【】の中身が**カテゴリ名と一致するときだけ**。
 * 古い記事は【Ubuntu24.04LTS】【React × Github Pages】のように技術名を【】に入れており、
 * ここを機械的に削ると検索語そのものがタイトルから消える（この2本は流入の上位を占めている）。
 *
 * カテゴリ名の一部だけを入れた【】も同じ扱いにする。「設定・環境構築」の
 * 記事の【環境構築】は、カテゴリ名を縮めただけで検索語ではない（#598）。
 *
 * ページ内の見出し（h1）や一覧の表示は元のタイトルのままなので、見た目は変わらない。
 *
 * Notion の SEO Title が入っていればそれを優先する。検索されている言葉
 * （「複数アカウント」「使い方」など）を、H1 を変えずに先頭へ置くため（#610）
 */
export function metaTitleOf({
  title,
  seoTitle,
  categoryName,
}: {
  title: string;
  seoTitle?: string;
  categoryName?: string;
}): string {
  if (seoTitle) return seoTitle;
  const prefix = title.match(/^【([^】]+)】/);
  if (prefix && categoryName && categoryName.includes(prefix[1])) {
    return title.slice(prefix[0].length).trim();
  }
  return title;
}
