'use client';
import { useEffect, useState } from 'react';

/**
 * 右下のボタン（FAB）を、下へ読み進めている間だけ引っ込めるかどうか。
 *
 * スマホでは本文の幅いっぱいに文字やコードが並ぶので、右下に固定したボタンが
 * どうしても本文・コードブロックの「コピー」ボタンに重なる（#555）。
 * 余白を足しても、スクロール中は必ずどこかの行に重なる。
 * Medium や X と同じく、下へ読み進めている間は隠し、
 * 少しでも上へ戻したとき（＝ナビゲーションを探しているとき）とページ末尾で出す。
 *
 * 開いた直後も隠しておく。以前は読み始めの 200px では出していたが、
 * スマホでは最初の画面の「この記事でわかること」の右端に重なっていた（PR #624 のスクショで確認）。
 *
 * PC 幅（lg 以上）は余白に収まって重ならないので、常に出したままにする。
 */
const DESKTOP_QUERY = '(min-width: 1024px)';
/** 指の小さなぶれで出たり消えたりしないよう、この量を超えて動いたときだけ判定する */
const THRESHOLD = 8;
/** ページ末尾のこの範囲に入ったら出す（記事末の共有・目次に戻る操作のため） */
const BOTTOM_MARGIN = 120;
/**
 * 上へ戻して出したあと、スクロールが止まってからこの時間で再び隠す（ms）。
 * 出ている間はどうしても本文の右端に重なるので、使わなければ引っ込める（PR #624 のスクショで確認）
 */
const IDLE_HIDE_MS = 3000;

export const useFabTucked = () => {
  // 最初は隠した状態で描く。出した状態から始めると、スマホでは開いた瞬間に
  // ボタンが見えてから滑って消える。PC は effect ですぐ出す
  const [tucked, setTucked] = useState(true);

  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_QUERY);
    let lastY = window.scrollY;
    let ticking = false;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const update = () => {
      ticking = false;
      clearTimeout(idleTimer);
      const y = window.scrollY;
      if (desktop.matches) {
        setTucked(false);
        lastY = y;
        return;
      }
      const nearBottom =
        window.innerHeight + y >= document.documentElement.scrollHeight - BOTTOM_MARGIN;
      if (nearBottom) {
        setTucked(false);
      } else if (y - lastY > THRESHOLD) {
        setTucked(true);
      } else if (lastY - y > THRESHOLD) {
        setTucked(false);
        idleTimer = setTimeout(() => setTucked(true), IDLE_HIDE_MS);
      } else {
        // しきい値に届かない小さな動きは、基準位置を更新しない。
        // 出ている最中の小さな動きでは、隠すまでの時間を数え直す
        idleTimer = setTimeout(() => setTucked(true), IDLE_HIDE_MS);
        return;
      }
      lastY = y;
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    // 開いた直後の状態を決める。PC なら出し、スマホでも本文が短く末尾が見えているなら出す
    update();

    window.addEventListener('scroll', onScroll, { passive: true });
    desktop.addEventListener('change', update);
    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener('scroll', onScroll);
      desktop.removeEventListener('change', update);
    };
  }, []);

  return tucked;
};
