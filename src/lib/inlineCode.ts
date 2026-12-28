/**
 * Notion のインラインコードを Markdown のコードに直す（バッククォートを含む文字にも対応する）。
 *
 * 「!`コマンド`」のような文字を1個のバッククォートで囲むと、途中でコードが閉じてしまう。
 * CommonMark の決まりに合わせ、中身に続けて出てくる数より1個多いバッククォートで囲む。
 * 中身の端がバッククォートのときは、内側に空白を1つ入れる（表示では消える）。
 *
 * scripts/inline-code.test.mjs が Node で直接読み込むので、ほかのファイルを import しないこと。
 */
export function toInlineCode(text: string): string {
  const runs = text.match(/`+/g);
  if (!runs) return `\`${text}\``;

  const fence = '`'.repeat(Math.max(...runs.map((run) => run.length)) + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}
