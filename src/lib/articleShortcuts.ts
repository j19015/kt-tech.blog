/**
 * 記事ページの j / k ショートカットの設定と、キーから移動先を決める処理（#814）。
 *
 * 1文字だけのショートカットは、音声入力やスクリーンリーダーの操作で意図せず動くことがある。
 * WCAG 2.2 の 2.1.4（レベルA）が切る手段を求めているので、オフを localStorage に残す。
 */
export const SHORTCUTS_KEY = 'kt-tech-article-shortcuts';

/**
 * 案内とオン・オフの切り替えを出す端末。hover のない端末はキーボードが無いことが多いので出さない。
 * 切り替えが見えない端末ではキーも動かさない。KeyboardNav の表示用のクラスと条件をそろえること。
 */
export const SHORTCUTS_MEDIA = '(hover: hover) and (pointer: fine)';

const listeners = new Set<() => void>();
// プライベートブラウズなどで localStorage に書けないときに、開いている間だけ覚えておく
let fallback: boolean | null = null;

export function shortcutsEnabled(): boolean {
  if (fallback !== null) return fallback;
  try {
    return localStorage.getItem(SHORTCUTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setShortcutsEnabled(enabled: boolean) {
  try {
    // 既定はオンなので、オフのときだけ書く
    if (enabled) localStorage.removeItem(SHORTCUTS_KEY);
    else localStorage.setItem(SHORTCUTS_KEY, 'off');
    fallback = null;
  } catch {
    fallback = enabled;
  }
  listeners.forEach((listener) => listener());
}

/** useSyncExternalStore 用。ほかのタブで変えたとき（storage イベント）も知らせる */
export function subscribeShortcuts(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'isComposing'>;

/** 押されたキーの移動先。移動しないキーなら undefined */
export function shortcutTarget(
  e: KeyLike,
  { prevUrl, nextUrl }: { prevUrl?: string; nextUrl?: string }
): string | undefined {
  // 変換中の「j」でページが移るとバグにしか見えない
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return undefined;
  if (e.key === 'j') return nextUrl;
  if (e.key === 'k') return prevUrl;
  return undefined;
}
