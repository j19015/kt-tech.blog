/**
 * 一覧の「3日前」の表記（src/lib/timeAgo.ts）のテスト。
 * PR Check が実行する。手元では `node --test scripts/time-ago.test.mjs`（Node 22.18 以上）
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timeAgo, updatedAgo } from '../src/lib/timeAgo.ts';

const at = (jst) => new Date(`${jst}+09:00`).getTime();

test('日本時間の朝9時より前でも、当日の記事は「今日」になる（#808）', () => {
  const now = at('2026-12-31T02:16:00');
  assert.equal(timeAgo('2026-12-31', now), '今日');
  assert.equal(timeAgo('2026-12-30', now), '昨日');
  assert.equal(timeAgo('2026-12-29', now), '2日前');
});

test('日付は日本時間の0時に切り替わる', () => {
  assert.equal(timeAgo('2026-12-31', at('2026-12-31T23:59:59')), '今日');
  assert.equal(timeAgo('2026-12-31', at('2027-01-01T00:00:00')), '昨日');
});

test('時刻つきの日付も日本時間の日付で数える', () => {
  // UTC の 12/30 16:00 は日本時間の 12/31 1:00
  assert.equal(timeAgo('2026-12-30T16:00:00.000Z', at('2026-12-31T12:00:00')), '今日');
});

test('先の日付は「今日」にし、長い期間は週・月・年で出す', () => {
  const now = at('2026-12-31T12:00:00');
  assert.equal(timeAgo('2027-01-02', now), '今日');
  assert.equal(timeAgo('2026-12-20', now), '1週間前');
  assert.equal(timeAgo('2026-10-31', now), '2ヶ月前');
  assert.equal(timeAgo('2023-10-01', now), '3年前');
});

test('更新日の言い方', () => {
  const now = at('2026-12-31T02:16:00');
  assert.equal(updatedAgo('2026-12-31', now), '今日更新');
  assert.equal(updatedAgo('2026-12-28', now), '3日前に更新');
});
