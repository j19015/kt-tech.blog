/**
 * Notion の誤った自動リンクの判定（src/lib/autoLink.ts、#780）のテスト。
 * PR Check が実行する。手元では `node --test scripts/auto-link.test.mjs`（Node 22.18 以上）
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAccidentalAutoLink } from '../src/lib/autoLink.ts';

test('ファイル名と同じ名前のドメインへのリンクは外す', () => {
  for (const [text, href] of [
    ['SKILL.md', 'http://skill.md/'],
    ['DETAILS.md', 'http://DETAILS.md'],
    ['CLAUDE.local.md', 'http://claude.local.md/'],
    ['setup.sh', 'http://setup.sh/'],
    ['main.py', 'http://main.py/'],
    ['lib.rs', 'http://lib.rs/'],
    ['application.properties', 'http://application.properties/'],
    ['console.group', 'http://console.group/'],
  ]) {
    assert.equal(isAccidentalAutoLink(text, href), true, `${text} -> ${href}`);
  }
});

test('サイト名へのリンクは残す', () => {
  for (const [text, href] of [
    ['kt-tech.blog', 'http://kt-tech.blog/'],
    ['workers.dev', 'http://workers.dev/'],
    ['notion.so', 'http://notion.so/'],
    ['bun.sh', 'http://bun.sh/'],
    ['docs.astral.sh', 'http://docs.astral.sh/'],
    ['obsidian.md', 'http://obsidian.md/'],
  ]) {
    assert.equal(isAccidentalAutoLink(text, href), false, `${text} -> ${href}`);
  }
});

test('書き手が付けたリンクは残す', () => {
  for (const [text, href] of [
    ['README.md', 'https://github.com/j19015/kt-tech.blog/blob/main/README.md'],
    ['README.md', 'http://example.com/README.md'],
    ['install.sh', 'https://install.sh/'],
    ['setup.sh', 'http://setup.sh/docs'],
    ['セットアップ手順', 'http://setup.sh/'],
    ['SKILL.md', '/blogs/claude-code-skills-guide'],
  ]) {
    assert.equal(isAccidentalAutoLink(text, href), false, `${text} -> ${href}`);
  }
});
