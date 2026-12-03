#!/usr/bin/env node
/**
 * Content linter - checks Notion articles for quality issues
 * Usage: node scripts/lint-content.mjs
 */

const NOTION_API_KEY = process.env.NOTION_API_KEY;
const DATABASE_ID = process.env.NOTION_DATABASE_ID || '2eca0ffb73d181ffba0aecf7cad44701';

if (!NOTION_API_KEY) {
  console.error('NOTION_API_KEY is required');
  process.exit(1);
}

async function fetchArticles() {
  const allPages = [];
  let cursor;
  do {
    const body = {
      page_size: 100,
      filter: { property: 'Status', select: { equals: 'Published' } },
      sorts: [{ property: 'Created', direction: 'descending' }],
    };
    if (cursor) body.start_cursor = cursor;
    const res = await fetch(`https://api.notion.com/v1/databases/${DATABASE_ID}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${NOTION_API_KEY}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    allPages.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return allPages;
}

async function notionGet(path) {
  const res = await fetch(`https://api.notion.com/v1/${path}`, {
    headers: {
      'Authorization': `Bearer ${NOTION_API_KEY}`,
      'Notion-Version': '2022-06-28',
    },
  });
  return res.json();
}

/** ブロックを子孫まで辿り、rich_text に付いたリンク（テキストと URL）を集める */
async function collectBodyLinks(blockId, links = []) {
  let cursor;
  do {
    const query = `page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`;
    const data = await notionGet(`blocks/${blockId}/children?${query}`);
    for (const block of data.results || []) {
      const value = block[block.type] || {};
      const richTexts = [...(value.rich_text || []), ...(value.caption || [])];
      if (block.type === 'table_row') {
        for (const cell of value.cells || []) richTexts.push(...cell);
      }
      for (const rt of richTexts) {
        if (rt.href) links.push({ text: rt.plain_text, url: rt.href });
      }
      if (block.has_children && block.type !== 'child_page' && block.type !== 'child_database') {
        await collectBodyLinks(block.id, links);
      }
    }
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return links;
}

/** プロパティの rich_text に付いたリンクを集める */
function collectPropertyLinks(props) {
  const links = [];
  for (const [name, prop] of Object.entries(props)) {
    for (const rt of prop?.rich_text || []) {
      if (rt.href) links.push({ text: rt.plain_text, url: rt.href, where: name });
    }
  }
  return links;
}

// 全角の括弧・句読点など。Notion の自動リンクが後ろの文まで URL に含めたときに出る（#597）
const FULLWIDTH_IN_URL = /[\u3000-\u303F\uFF00-\uFFEF]/;

/** リンク1件を検査し、問題があれば説明を返す */
export function checkLink({ text, url, where }) {
  const problems = [];
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // デコードできない URL はそのまま見る
  }
  if (FULLWIDTH_IN_URL.test(decoded)) {
    problems.push('URL に全角の記号が入っている');
  }
  if (/^http:\/\//i.test(url)) {
    problems.push('http:// のリンク');
  }
  // 「Herdr.app」のような製品名を Notion がドメインと見なしてリンクにしたもの
  if (/^https?:\/\/[^/]*[A-Z]/.test(url)) {
    problems.push('ホスト名に大文字がある（製品名が自動でリンクになった可能性）');
  }
  const label = where ? `${where}: ` : '';
  return problems.map((p) => `Link ${p}: ${label}「${text}」 -> ${url}`);
}

async function main() {
  console.log('Checking published articles...\n');
  const articles = await fetchArticles();
  const issues = [];

  for (const page of articles) {
    const props = page.properties;
    const title = props.Title?.title?.[0]?.plain_text || '(no title)';
    const id = page.id;
    const articleIssues = [];

    // Check eyecatch
    if (!props.Eyecatch?.url) {
      articleIssues.push('Eyecatch missing');
    }

    // Check OGP description
    const ogp = props['OGP Description']?.rich_text?.[0]?.plain_text;
    if (!ogp) {
      articleIssues.push('OGP Description missing');
    } else if (ogp.length > 160) {
      articleIssues.push(`OGP Description too long (${ogp.length} chars, max 160)`);
    }

    // Check tags
    const tags = props.Tags?.multi_select || [];
    if (tags.length === 0) {
      articleIssues.push('No tags');
    }

    // Check category
    if (!props.Category?.select?.name) {
      articleIssues.push('No category');
    }

    // Check slug
    const slug = props.Slug?.rich_text?.[0]?.plain_text;
    if (!slug) {
      articleIssues.push('No slug (using page ID as URL)');
    }

    // Check links in properties and body (#597)
    const links = [...collectPropertyLinks(props), ...(await collectBodyLinks(id))];
    for (const link of links) {
      articleIssues.push(...checkLink(link));
    }

    if (articleIssues.length > 0) {
      issues.push({ title, id, issues: articleIssues });
    }
  }

  if (issues.length === 0) {
    console.log(`All ${articles.length} articles passed content checks.`);
  } else {
    console.log(`Found issues in ${issues.length}/${articles.length} articles:\n`);
    for (const { title, issues: articleIssues } of issues) {
      console.log(`  ${title}`);
      for (const issue of articleIssues) {
        console.log(`    - ${issue}`);
      }
      console.log('');
    }
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}
