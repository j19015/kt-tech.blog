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
 * PC 幅（lg 以上）は余白に収まって重ならないので、常に出したままにする。
 */
const DESKTOP_QUERY = '(min-width: 1024px)';
/** これより上では隠さない。読み始めの位置でボタンの存在に気づけるように */
const TOP_MARGIN = 200;
/** 指の小さなぶれで出たり消えたりしないよう、この量を超えて動いたときだけ判定する */
const THRESHOLD = 8;
/** ページ末尾のこの範囲に入ったら出す（記事末の共有・目次に戻る操作のため） */
const BOTTOM_MARGIN = 120;

export const useFabTucked = () => {
  const [tucked, setTucked] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_QUERY);
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = window.scrollY;
      if (desktop.matches) {
        setTucked(false);
        lastY = y;
        return;
      }
      const nearBottom =
        window.innerHeight + y >= document.documentElement.scrollHeight - BOTTOM_MARGIN;
      if (y < TOP_MARGIN || nearBottom) {
        setTucked(false);
      } else if (y - lastY > THRESHOLD) {
        setTucked(true);
      } else if (lastY - y > THRESHOLD) {
        setTucked(false);
      } else {
        // しきい値に届かない小さな動きは、基準位置を更新しない
        return;
      }
      lastY = y;
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    desktop.addEventListener('change', update);
    return () => {
      window.removeEventListener('scroll', onScroll);
      desktop.removeEventListener('change', update);
    };
  }, []);

  return tucked;
};
