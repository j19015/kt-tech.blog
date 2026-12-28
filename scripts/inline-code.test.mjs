/**
 * バッククォートを含むインラインコード（src/lib/inlineCode.ts）のテスト。
 * PR Check が実行する。手元では `node --test scripts/inline-code.test.mjs`（Node 22.18 以上）
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import MarkdownIt from 'markdown-it';
import { toInlineCode } from '../src/lib/inlineCode.ts';

const md = new MarkdownIt({ html: true });
const codeOf = (text) =>
  md.parseInline(`前 ${toInlineCode(text)} 後`)[0].children.filter((t) => t.type === 'code_inline').map((t) => t.content);

test('バッククォートの無いコードは今までと同じ', () => {
  assert.equal(toInlineCode('npm ci'), '`npm ci`');
});

test('バッククォートを含むコードが途中で切れない', () => {
  for (const text of ['!`コマンド`', '```!', '`', 'a`b', '``x`']) {
    assert.deepEqual(codeOf(text), [text]);
  }
});
