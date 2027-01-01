/**
 * 記事ページの j / k ショートカット（src/lib/articleShortcuts.ts）のテスト（#814）。
 * PR Check が実行する。手元では `node --test scripts/article-shortcuts.test.mjs`（Node 22.18 以上）
 */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  SHORTCUTS_KEY,
  setShortcutsEnabled,
  shortcutTarget,
  shortcutsEnabled,
  subscribeShortcuts,
} from '../src/lib/articleShortcuts.ts';

const useStorage = (storage) =>
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

beforeEach(() => {
  globalThis.window = new EventTarget();
  useStorage(memoryStorage());
  setShortcutsEnabled(true);
});

const urls = { prevUrl: '/blogs/prev', nextUrl: '/blogs/next' };
const press = (key, extra = {}) => ({ key, metaKey: false, ctrlKey: false, altKey: false, isComposing: false, ...extra });

test('j で次、k で前の記事へ移る', () => {
  assert.equal(shortcutTarget(press('j'), urls), '/blogs/next');
  assert.equal(shortcutTarget(press('k'), urls), '/blogs/prev');
  assert.equal(shortcutTarget(press('a'), urls), undefined);
});

test('移る先が無いときは何もしない', () => {
  assert.equal(shortcutTarget(press('j'), { prevUrl: '/blogs/prev' }), undefined);
});

test('⌘K や Ctrl+K、変換中のキーでは移らない', () => {
  for (const extra of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { isComposing: true }]) {
    assert.equal(shortcutTarget(press('k', extra), urls), undefined);
  }
});

test('既定はオンで、オフにすると localStorage に残る', () => {
  assert.equal(shortcutsEnabled(), true);
  setShortcutsEnabled(false);
  assert.equal(localStorage.getItem(SHORTCUTS_KEY), 'off');
  assert.equal(shortcutsEnabled(), false);
  setShortcutsEnabled(true);
  assert.equal(localStorage.getItem(SHORTCUTS_KEY), null);
  assert.equal(shortcutsEnabled(), true);
});

test('localStorage に書けなくても、開いている間はオフになる', () => {
  const fail = () => {
    throw new Error('denied');
  };
  useStorage({ getItem: fail, setItem: fail, removeItem: fail });
  assert.equal(shortcutsEnabled(), true);
  setShortcutsEnabled(false);
  assert.equal(shortcutsEnabled(), false);
});

test('切り替えと、ほかのタブでの変更を知らせる', () => {
  let called = 0;
  const unsubscribe = subscribeShortcuts(() => called++);
  setShortcutsEnabled(false);
  window.dispatchEvent(new Event('storage'));
  assert.equal(called, 2);
  unsubscribe();
  setShortcutsEnabled(true);
  window.dispatchEvent(new Event('storage'));
  assert.equal(called, 2);
});
