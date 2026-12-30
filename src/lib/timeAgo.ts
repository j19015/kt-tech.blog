/**
 * 「3日前」のような相対表記。日本時間の日付どうしの差で数える。
 *
 * 以前は公開日（日付だけの文字列）と今の時刻の差を24時間で割っていた。
 * 日付だけの文字列は UTC の0時、つまり日本時間の朝9時として読まれるため、
 * 朝9時までは当日の記事が「-1日前」、前々日の記事が「昨日」と出ていた（#808）。
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間で何日目か（1970-01-01 が0） */
const jstDay = (ms: number) => Math.floor((ms + JST_OFFSET_MS) / DAY_MS);

export function timeAgo(date: string, now: number = Date.now()): string {
  const days = jstDay(now) - jstDay(new Date(date).getTime());
  // 日付を先にして公開した記事も「今日」とする
  if (days <= 0) return '今日';
  if (days === 1) return '昨日';
  if (days < 7) return `${days}日前`;
  if (days < 30) return `${Math.floor(days / 7)}週間前`;
  if (days < 365) return `${Math.floor(days / 30)}ヶ月前`;
  return `${Math.floor(days / 365)}年前`;
}

/** 更新日の表示。「今日に更新」は不自然なので、今日と昨日だけ言い方を変える */
export function updatedAgo(date: string, now: number = Date.now()): string {
  const ago = timeAgo(date, now);
  return ago === '今日' || ago === '昨日' ? `${ago}更新` : `${ago}に更新`;
}
