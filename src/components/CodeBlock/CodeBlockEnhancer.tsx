'use client';
import { useEffect } from 'react';

/** これ以上の高さのコードブロックは折りたたむ（px） */
const COLLAPSE_THRESHOLD = 420;

/**
 * 記事本文のコードブロックに「コピー」と「折りたたみ」を後付けする。
 *
 * サーバー側でボタンまで出力してしまうと、JS が動かない環境で
 * 押しても何も起きないボタンが残る。DOM 操作で足すことで、
 * 実際に動く場合だけ操作系が現れるようにしている。
 */
export const CodeBlockEnhancer = () => {
  useEffect(() => {
    const cleanups: (() => void)[] = [];

    const targets = Array.from(document.querySelectorAll<HTMLElement>('.znc .code-block')).flatMap((block) => {
      const pre = block.querySelector('pre');
      const code = block.querySelector('code');
      const bar = block.querySelector('.code-block__bar');
      if (!pre || !code || !bar || block.dataset.enhanced === 'true') return [];
      return [{ block, pre, code, bar }];
    });

    // 高さは DOM を書き換える前に全部まとめて測る。
    // 以前はブロックごとに「ボタンを足す（書き込み）→ scrollHeight を読む」を繰り返していたため、
    // コードブロックの数だけページ全体のレイアウトが強制的にやり直され、
    // コードの多い記事では読み込み直後にメインスレッドが止まっていた（#618）。
    const heights = targets.map(({ pre }) => pre.scrollHeight);
    // 横にはみ出しているか。スマホでは長いコマンドが途中で切れ、横スクロールしないと読めない（#558）
    // ハイライト済みのブロックは hljs のテーマ（pre code.hljs { overflow-x: auto }）で
    // <code> の方がスクロールするため、<pre> だけ測ると常に「はみ出していない」になる。両方測る。
    const overflows = targets.map(
      ({ pre, code }) => pre.scrollWidth > pre.clientWidth + 1 || code.scrollWidth > code.clientWidth + 1,
    );

    targets.forEach(({ block, code, bar }, i) => {
      block.dataset.enhanced = 'true';

      // --- コピー ---
      const copy = document.createElement('button');
      copy.className = 'code-block__btn';
      copy.type = 'button';
      copy.textContent = 'コピー';
      copy.setAttribute('aria-label', 'コードをコピー');
      let resetTimer: ReturnType<typeof setTimeout> | undefined;
      const onCopy = () => {
        navigator.clipboard
          .writeText(code.textContent || '')
          .then(() => {
            copy.textContent = 'コピーしました';
            copy.classList.add('is-copied');
            if (typeof window !== 'undefined' && (window as any).gtag) {
              (window as any).gtag('event', 'code_copy', {
                event_category: 'Engagement',
                event_label: code.className || 'unknown',
              });
            }
          })
          .catch(() => {
            // HTTPS外や権限拒否で失敗することがある。無反応だと壊れて見えるので伝える
            copy.textContent = 'コピーできませんでした';
          })
          .finally(() => {
            clearTimeout(resetTimer);
            resetTimer = setTimeout(() => {
              copy.textContent = 'コピー';
              copy.classList.remove('is-copied');
            }, 2000);
          });
      };
      copy.addEventListener('click', onCopy);
      bar.appendChild(copy);
      cleanups.push(() => {
        clearTimeout(resetTimer);
        copy.removeEventListener('click', onCopy);
      });

      // --- 折り返し ---
      // はみ出しているブロックにだけ出す。折り返すとコマンドの1行がどこで切れているか
      // 分かりにくくなるので、既定は今まで通り横スクロールのままにして、読みたい人が選ぶ（#558）
      if (overflows[i]) {
        const wrap = document.createElement('button');
        wrap.className = 'code-block__btn';
        wrap.type = 'button';
        const syncWrap = (wrapped: boolean) => {
          block.classList.toggle('is-wrapped', wrapped);
          wrap.textContent = wrapped ? '折り返さない' : '折り返す';
        };
        const onWrap = () => syncWrap(!block.classList.contains('is-wrapped'));
        syncWrap(false);
        wrap.addEventListener('click', onWrap);
        bar.insertBefore(wrap, copy);
        cleanups.push(() => wrap.removeEventListener('click', onWrap));
      }

      // --- 折りたたみ ---
      // 設定ファイル全文のような長いコードは画面数枚分の高さになり、
      // 本文の流れが途切れる。一定の高さを超えるものだけ畳んでおく。
      if (heights[i] <= COLLAPSE_THRESHOLD) return;

      const toggle = document.createElement('button');
      toggle.className = 'code-block__expand';
      toggle.type = 'button';
      const sync = (collapsed: boolean) => {
        block.classList.toggle('is-collapsed', collapsed);
        toggle.textContent = collapsed ? 'すべて表示' : '折りたたむ';
        toggle.setAttribute('aria-expanded', String(!collapsed));
      };
      const onToggle = () => {
        const wasCollapsed = block.classList.contains('is-collapsed');
        sync(!wasCollapsed);
        // 閉じたときは先頭が画面外に飛びやすいので、ブロックの頭に戻す
        if (wasCollapsed === false) block.scrollIntoView({ block: 'nearest' });
      };
      toggle.addEventListener('click', onToggle);
      sync(true);
      block.appendChild(toggle);
      cleanups.push(() => toggle.removeEventListener('click', onToggle));
    });

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return null;
};
