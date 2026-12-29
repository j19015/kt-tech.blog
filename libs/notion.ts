import { cache } from 'react';
import { signImageBlockId } from './imageSignature';
import { embedToHtml } from '../src/lib/embed';
import { isAccidentalAutoLink } from '../src/lib/autoLink';
import { toInlineCode } from '../src/lib/inlineCode';

// Notion REST API を直接fetch（Edge Runtime互換、@notionhq/client不使用）
const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

// Notion の公開APIは「平均3リクエスト/秒」で絞られる。このブログはページを描くたびに
// Notion を叩くので、クローラや連続アクセスが重なるとすぐ 429 に触れる。
// 1回きりの失敗で throw すると、それがそのまま feed.xml / sitemap.xml の 500 になる。
// （記事ページは CDN の stale-while-revalidate に守られて表面化しないので気付きにくい）
const MAX_ATTEMPTS = 3;

/**
 * 1回の待ちの上限。
 *
 * Notion は Retry-After に 9〜30 秒を返してくる。人が画面を見ている描画で
 * その通り待つわけにはいかないので、既定は短く切って諦める（従来どおり throw する）。
 *
 * 一方 feed.xml / sitemap.xml を読むのはクローラと GitHub Actions だけで、
 * 誰も待っていない。そちらは `BOT_RETRY_WAIT_MS` を渡して Notion の言い値どおり待たせる。
 * 待てば通るものを 500 で返すと、1日1回しか読まない相手には
 * 「フィードが壊れている」としか見えない。
 */
const DEFAULT_RETRY_WAIT_MS = 2000;
export const BOT_RETRY_WAIT_MS = 20000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 429 と 5xx だけ引き直す。401/404 のような直しようのない失敗は即座に諦める */
function isRetriable(status: number) {
  return status === 429 || status >= 500;
}

function retryWaitMs(res: Response, attempt: number, capMs: number) {
  const retryAfter = Number(res.headers.get('Retry-After'));
  const advised = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0;
  // Retry-After が無ければ 250ms から倍々にする
  return Math.min(advised || 250 * 2 ** attempt, capMs);
}

type NotionFetchOptions = {
  method?: string;
  body?: any;
  revalidate?: number;
  /** 1回の待ちの上限。クローラ向けの経路だけ長くする */
  retryWaitCapMs?: number;
};

// Notion API fetch（Edge Runtimeではリクエスト毎に新インスタンスのためグローバルレート制限不要）
async function notionFetch(path: string, options: NotionFetchOptions = {}) {
  const capMs = options.retryWaitCapMs ?? DEFAULT_RETRY_WAIT_MS;

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${NOTION_API_BASE}${path}`, {
      method: options.method || 'GET',
      headers: {
        'Authorization': `Bearer ${process.env.NOTION_API_KEY}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    if (res.ok) return res.json();

    if (attempt < MAX_ATTEMPTS - 1 && isRetriable(res.status)) {
      await sleep(retryWaitMs(res, attempt, capMs));
      continue;
    }
    throw new Error(`Notion API error: ${res.status} ${await res.text()}`);
  }
}

// 既存のmicrocms.tsと同じ型インターフェースを維持
/** 連載。Notion の `Series`（Select）と `SeriesOrder`（Number）から作る */
export type Series = {
  name: string;
  /** 連載内の順序。未設定なら 0（公開日順にフォールバックする） */
  order: number;
};

/** 更新履歴の1行。`YYYY-MM-DD 内容` の形で書かれたものを分解したもの */
export type ChangelogEntry = {
  date: string;
  description: string;
};

export type Blog = {
  id: string; // Slug (microCMS IDまたはNotion page ID)
  /** Notion のページID（ハイフン付き）。本文画像の公開確認（/api/notion-image）で使う */
  pageId: string;
  title: string;
  body: string;
  ogpDescription?: string;
  /**
   * 検索結果・OGP 用のタイトル。Notion の SEO Title プロパティ。
   * 記事の H1 や一覧の表示は title のまま、<title> だけ検索語に寄せたいときに使う（#610）
   */
  seoTitle?: string;
  /** 「この記事でわかること」。Notion の Summary プロパティを改行で分割したもの */
  summary?: string[];
  /** 前提知識・動作環境。Notion の Prerequisites プロパティ */
  prerequisites?: string;
  /** 更新履歴。Notion の Changelog プロパティ */
  changelog?: ChangelogEntry[];
  eyecatch?: { url: string; height?: number; width?: number };
  category?: Category;
  tags?: Tag[];
  series?: Series;
  /**
   * 読了の目安（分）。Notion の ReadingTime。CI（scripts/sync-article-meta.mjs）が本文から計算して書く。
   * 一覧は本文を取得しないので、ここが無いと読了時間を出せない（#498）
   */
  readingMinutes?: number;
  createdAt: string;
  /**
   * 本文が最後に変わった日時（Notion の ContentUpdated）。未設定なら last_edited_time。
   * last_edited_time はタグの変更や CI によるプロパティの書き込みでも動くので、そのままでは使えない（#458）
   */
  updatedAt: string;
  /**
   * Notion の last_edited_time。R2 に置いたページが、直す前の記事から描いたものかを見分ける（#787）。
   * 読者に見せる「最終更新」には updatedAt を使う
   */
  lastEditedAt?: string;
  publishedAt: string;
  revisedAt: string;
};

export type BlogProps = {
  contents: Blog[];
};

export type Tag = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string;
  revisedAt: string;
};

export type Category = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string;
  revisedAt: string;
};

// REST APIでは Database ID を使用（data_source_idではない）
const DATABASE_ID = process.env.NOTION_DATABASE_ID || '2eca0ffb73d181ffba0aecf7cad44701';

if (!process.env.NOTION_API_KEY) {
  throw new Error('NOTION_API_KEY is required');
}

/** Notion のページ・ブロックID（UUID。ハイフンの有無は問わない） */
const NOTION_ID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export function isNotionId(value: string): boolean {
  return NOTION_ID_RE.test(value);
}

/** ハイフンの有無と大文字小文字を揃えて ID を比べられるようにする */
export function normalizeNotionId(id: string): string {
  return id.replace(/-/g, '').toLowerCase();
}

/**
 * 記事DBに属していて、Status が Published のページか。
 *
 * page ID を直接渡す経路（`/pages/{id}`）は DB を経由しないので、Status だけでなく
 * 「記事DBのページであること」も確かめる。インテグレーションに共有された
 * 別のページが、たまたま Status=Published を持っていても記事として扱わない。
 */
export function isPublishedArticlePage(page: any): boolean {
  return (
    page?.object === 'page' &&
    page?.archived !== true &&
    page?.parent?.type === 'database_id' &&
    normalizeNotionId(String(page.parent.database_id)) === normalizeNotionId(DATABASE_ID) &&
    page?.properties?.Status?.select?.name === 'Published'
  );
}

// Notionのrich_textからプレーンテキストを取得
function richTextToPlain(richText: any[]): string {
  return richText?.map((t: any) => t.plain_text).join('') || '';
}


// NotionのページプロパティからBlog型に変換
function nameToSlug(name: string): string {
  return name.toLowerCase().trim();
}

function pageToTag(name: string): Tag {
  const id = nameToSlug(name);
  const now = new Date().toISOString();
  return { id, name, createdAt: now, updatedAt: now, publishedAt: now, revisedAt: now };
}

function pageToCategory(name: string): Category {
  const id = nameToSlug(name);
  const now = new Date().toISOString();
  return { id, name, createdAt: now, updatedAt: now, publishedAt: now, revisedAt: now };
}

// 子ブロックを全件取得する（Notion APIは1回あたり最大100件しか返さない）
async function fetchAllChildren(blockId: string): Promise<any[]> {
  const blocks: any[] = [];
  let cursor: string | undefined;

  do {
    const params = new URLSearchParams({ page_size: '100' });
    if (cursor) params.set('start_cursor', cursor);
    const response: any = await notionFetch(`/blocks/${blockId}/children?${params}`);
    blocks.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);

  return blocks;
}

// リスト系ブロックが連続する場合は空行を挟まない。
// 空行を挟むとmarkdown-itがloose list扱いにして各項目を<p>で包むため、行間が崩れる。
const LIST_BLOCK_TYPES = new Set(['bulleted_list_item', 'numbered_list_item', 'to_do']);

// Markdownのテーブルは | をセル区切りとして解釈するため、セル内の | はエスケープする。
// 改行もテーブルを壊すので <br> に置き換える。
function escapeTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

// リスト項目と、その子ブロックを字下げして返す。
// CommonMarkでは子リストを親マーカーの文字数ぶん字下げする必要がある（"- "なら2、"1. "なら3）。
async function listItemToMarkdown(
  block: any,
  indent: string,
  marker: string,
  body: string
): Promise<string> {
  const line = `${indent}${marker}${body}`;
  if (!block.has_children) return line;
  const children = await blocksToMarkdown(block.id, indent + ' '.repeat(marker.length));
  return children ? `${line}\n${children}` : line;
}

// 1ブロックをMarkdownに変換する。出力する必要のないブロックは null を返す。
async function blockToMarkdown(block: any, indent: string): Promise<string | null> {
  switch (block.type) {
    // 見出しの絵文字は残す。書き手が意図して付けた視覚的な手がかりなので、
    // 本文から消してしまう理由がない。目次が煩雑になるのを避けたいだけなら
    // 目次を作る側（extractHeadings）で落とせば足りる。
    //
    // レベルは1段下げる。ページの <h1> は記事タイトルなので、本文の
    // Notion heading_1 をそのまま # にすると h1 が複数になり、
    // 「どれが記事タイトルか」がスクリーンリーダーにも検索エンジンにも
    // 判別できなくなる。見た目は markdown.css 側を1段ずらして合わせてある。
    // heading_1 を1つも使っていない記事は、pageToBlog で全体を1段上げる（#599）。
    //
    // 本文と同じく `escapeInlineText` を通す。markdown-it は html: true なので、
    // 見出しに書いた `<img onerror=...>` がそのままタグになってしまう。
    // 絵文字や日本語には触れないので、表示・アンカーID・目次は変わらない
    // （& や < は markdown-it が実体参照を解いてから slugify に渡す）。
    case 'heading_1':
      return `${indent}## ${escapeInlineText(richTextToPlain(block.heading_1.rich_text))}`;
    case 'heading_2': {
      const h2Text = richTextToPlain(block.heading_2.rich_text).trim();
      // 「目次」見出しはスキップ（ブログ側で自動生成するため）
      if (h2Text === '目次') return null;
      return `${indent}### ${escapeInlineText(h2Text)}`;
    }
    case 'heading_3':
      return `${indent}#### ${escapeInlineText(richTextToPlain(block.heading_3.rich_text))}`;
    case 'paragraph': {
      // 目次はブログ側で自動生成するので、目印として書かれた `[toc]` の段落は落とす。
      // 以前はレンダリング後のHTMLに対して4本の正規表現を当てていたため、
      // コードブロック内に書いた `[toc]` まで消えて記法の解説記事が書けなかった。
      // 段落ブロック単位で判定すればコードには一切触れない。
      if (/^"?\[toc\]"?$/i.test(richTextToPlain(block.paragraph.rich_text).trim())) return null;
      return `${indent}${richTextToMarkdown(block.paragraph.rich_text)}`;
    }
    case 'bulleted_list_item':
      return listItemToMarkdown(block, indent, '- ', richTextToMarkdown(block.bulleted_list_item.rich_text));
    case 'numbered_list_item':
      return listItemToMarkdown(block, indent, '1. ', richTextToMarkdown(block.numbered_list_item.rich_text));
    case 'to_do': {
      // チェックボックスは表示専用。<li>のクラス付けはレンダリング側で行う。
      const checked = block.to_do.checked ? ' checked' : '';
      const body = `<input type="checkbox" disabled${checked}> ${richTextToMarkdown(block.to_do.rich_text)}`;
      return listItemToMarkdown(block, indent, '- ', body);
    }
    case 'code': {
      const code = richTextToPlain(block.code.rich_text)
        .split('\n')
        .map((line: string) => `${indent}${line}`)
        .join('\n');
      // Notion の言語名は "plain text" のように空白を含むことがある。
      // 情報文字列の区切りは空白なので、そのまま出すと言語が "plain" として扱われる。
      const raw = (block.code.language || '').trim().toLowerCase().replace(/\s+/g, '-');
      const lang = raw === 'plain-text' ? 'text' : raw;
      // コードブロックのキャプションはファイル名を書く用途で使われる。
      // Zenn と同じ `言語:ファイル名` 形式で情報文字列に載せる
      // （キャプション側に `{1,3-5}` と書けば行ハイライトの指定もそのまま通る）。
      // 情報文字列は1行で完結させる必要があるので、改行とバッククォートは潰す。
      // そのまま流すとフェンスが壊れて、コードが本文として描画されてしまう。
      const caption = block.code.caption
        ? richTextToPlain(block.code.caption).replace(/\s+/g, ' ').replace(/`/g, '').trim()
        : '';
      const info = caption ? `${lang || 'text'}:${caption}` : lang;
      return `${indent}\`\`\`${info}\n${code}\n${indent}\`\`\``;
    }
    case 'image': {
      // Notion がアップロード画像に返す URL は署名付きで、有効期限が1時間しかない。
      // 記事HTMLは CDN に最大24時間残るので、そのまま埋めると画像が404になる。
      // 失効しない自前のURLを挟み、実際の署名付きURLはリクエスト時に取り直す。
      // `?s=` は blockId の署名。本文に載せたブロック以外で Notion を叩かせない（#570）
      const url = block.image.type === 'external'
        ? block.image.external.url
        : `/api/notion-image/${block.id}?s=${await signImageBlockId(block.id)}`;
      const caption = block.image.caption ? richTextToPlain(block.image.caption) : '';
      return `${indent}![${caption}](${url})`;
    }
    case 'bookmark':
      return block.bookmark.url ? `${indent}${block.bookmark.url}` : null;
    case 'divider':
      return `${indent}---`;
    case 'quote': {
      // 引用は blockquote として出力する。calloutに変換すると補足Tipsと見分けがつかなくなる。
      const text = richTextToMarkdown(block.quote.rich_text);
      const children = block.has_children ? await blocksToMarkdown(block.id) : '';
      let body = children ? `${text}\n\n${children}` : text;

      // 最終行が `— 出典` で始まっていれば <cite> として切り出す。
      // 技術記事の引用は公式ドキュメントや書籍からが大半で、出典が無いと
      // 引用としての価値が落ちる。これまでは書き手が本文に手で書くしかなく、
      // 表記もバラバラだった。`—`（em dash）/`―`/`--` を目印にする。
      const lines = body.split('\n');
      const cite = lines[lines.length - 1]?.match(/^\s*(?:—|―|--)\s*(.+?)\s*$/);
      if (cite && lines.length > 1) {
        lines.pop();
        // 空行を挟んで独立した段落にする。詰めると引用本文と地続きに見える
        while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
        body = `${lines.join('\n')}\n\n<cite>${cite[1]}</cite>`;
      }

      return body
        .split('\n')
        .map((line) => `${indent}>${line ? ` ${line}` : ''}`)
        .join('\n');
    }
    case 'callout': {
      const icon = block.callout.icon?.emoji || 'ℹ️';
      const color = block.callout.color || 'default';
      const text = richTextToMarkdown(block.callout.rich_text);
      const children = block.has_children ? await blocksToMarkdown(block.id) : '';
      const body = children ? `${text}\n\n${children}` : text;
      // ::: マーカーはレンダリング側が行頭のものだけを拾うため、字下げしない。
      // リスト内のcalloutはリストから抜けた見た目になるが、マーカーが壊れるよりは良い。
      return `:::callout{icon="${icon}" color="${color}"}\n${body}\n:::`;
    }
    case 'toggle': {
      // 折りたたみは <details> にする。子ブロックを取らないと中身が丸ごと消えてしまう。
      const summary = richTextToMarkdown(block.toggle.rich_text);
      const children = block.has_children ? await blocksToMarkdown(block.id, indent) : '';
      if (!children) return `${indent}${summary}`;
      // 前後に空行を挟むことで、<details>内のMarkdownがそのまま解釈される
      return `${indent}<details>\n${indent}<summary>${summary}</summary>\n\n${children}\n\n${indent}</details>`;
    }
    case 'table_of_contents':
      // 目次は自動生成するのでスキップ
      return null;
    case 'table': {
      const rows = (await fetchAllChildren(block.id)).filter((row: any) => row.type === 'table_row');
      if (rows.length === 0) return null;

      const width: number = block.table?.table_width ?? rows[0].table_row.cells.length;
      const hasHeader: boolean = block.table?.has_column_header ?? true;
      const toRow = (cells: any[]) =>
        `${indent}| ${Array.from({ length: width }, (_, i) =>
          escapeTableCell(richTextToMarkdown(cells[i] ?? []))
        ).join(' | ')} |`;
      const separator = `${indent}| ${Array.from({ length: width }, () => '---').join(' | ')} |`;

      const lines: string[] = [];
      if (hasHeader) {
        lines.push(toRow(rows[0].table_row.cells), separator);
        rows.slice(1).forEach((row: any) => lines.push(toRow(row.table_row.cells)));
      } else {
        // Markdownのテーブルはヘッダー行が必須なので、空のヘッダーを置いて全行をデータとして扱う
        lines.push(`${indent}|${' |'.repeat(width)}`, separator);
        rows.forEach((row: any) => lines.push(toRow(row.table_row.cells)));
      }
      return lines.join('\n');
    }
    case 'equation': {
      // これまで default に落ちて、ブロック数式は跡形もなく消えていた
      const expression = block.equation?.expression;
      return expression ? `${indent}$$\n${indent}${expression}\n${indent}$$` : null;
    }
    case 'embed':
    case 'video':
    case 'link_preview': {
      // これまで default に落ちて丸ごと消えていた。YouTube の解説動画も
      // CodeSandbox の動くサンプルも、公開されたページには何も残らなかった。
      const url: string | undefined =
        block[block.type]?.url ?? block[block.type]?.external?.url ?? block[block.type]?.file?.url;
      if (!url) return null;
      const html = embedToHtml(url);
      // 埋め込みに対応していないURLは素のリンクとして出し、
      // レンダリング側のリンクカード化に任せる
      return `${indent}${html ?? url}`;
    }
    default:
      // 未対応ブロックは出力できないため、開発時に気づけるよう警告する
      if (process.env.NODE_ENV !== 'production') {
        console.warn(`[notion] 未対応のブロックをスキップしました: type=${block.type} id=${block.id}`);
      }
      return null;
  }
}

// Notionのブロックをマークダウンに変換
// indent はリストのネスト表現に使う
async function blocksToMarkdown(blockId: string, indent = ''): Promise<string> {
  const blocks = await fetchAllChildren(blockId);
  const parts: { type: string; text: string }[] = [];

  for (const block of blocks) {
    const text = await blockToMarkdown(block, indent);
    if (text === null) continue;
    parts.push({ type: block.type, text });
  }

  return parts
    .map((part, i) => {
      if (i === 0) return part.text;
      const tight = LIST_BLOCK_TYPES.has(part.type) && LIST_BLOCK_TYPES.has(parts[i - 1].type);
      return `${tight ? '\n' : '\n\n'}${part.text}`;
    })
    .join('');
}

// rich_textをマークダウン形式に変換 (インライン装飾対応)
// bold/italic/codeが混在する場合はHTMLタグで出力して確実に変換
// レンダリング側の markdown-it は html: true で動くため、本文に生の <  > が
// 残っているとそのままタグとして解釈される。Notion に `<img onerror=...>` と
// 書けば実行されてしまう状態だった。記事を書けるのは本人だけなので実害は
// 限定的だが、意図せずタグが壊れる事故のほうが起きやすい。
function escapeInlineText(text: string): string {
  return (
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      // Notion の数式は equation 型として別に届くので、本文に出てくる $ は
      // ただのドル記号。実体参照にしておかないと「$100 から $200」のような
      // 文が数式として解釈されてしまう。
      .replace(/\$/g, '&#36;')
  );
}

function richTextToMarkdown(richText: any[]): string {
  if (!richText) return '';
  return richText.map((t: any) => {
    // 数式は plain_text に LaTeX ソースがそのまま入っている。
    // エスケープする前に取り出さないと、\frac{...} が本文に生で出てしまう。
    if (t.type === 'equation' && t.equation?.expression) {
      return `$${t.equation.expression}$`;
    }
    const annotations = t.annotations || {};
    // 「SKILL.md」のようなファイル名を Notion がサイト名とみなしてリンクにすることがある。
    // 押すと無関係なサイトへ飛ぶので、リンクを外してインラインコードで出す（#780）
    const isAutoLinked = Boolean(t.href) && isAccidentalAutoLink(t.plain_text, String(t.href));
    // インラインコードの中身は markdown-it 側でエスケープされる。
    // ここで先にエスケープすると `&lt;` がそのまま画面に出てしまう。
    let text = annotations.code || isAutoLinked
      ? toInlineCode(t.plain_text)
      : escapeInlineText(t.plain_text);
    if (annotations.bold) text = `<strong>${text}</strong>`;
    if (annotations.italic) text = `<em>${text}</em>`;
    if (annotations.strikethrough) text = `<del>${text}</del>`;
    if (annotations.underline) text = `<u>${text}</u>`;
    // 背景色ハイライトのみ <mark> として残す。
    // 文字色はサイトの配色を壊すため反映しない。
    if (typeof annotations.color === 'string' && annotations.color.endsWith('_background')) {
      text = `<mark class="mark-${annotations.color.replace('_background', '')}">${text}</mark>`;
    }
    if (t.href && !isAutoLinked) {
      // リンク先は <...> で囲む。素の `[text](url)` だと URL に空白や ) が
      // 含まれるだけでリンクが壊れ、後続の本文まで巻き込む。
      // javascript: などの危険なスキームは markdown-it の validateLink が既に弾く。
      text = `[${text}](<${String(t.href).replace(/[<>]/g, encodeURIComponent)}>)`;
    }
    return text;
  }).join('');
}

/**
 * 更新履歴のテキストを解釈する。
 *
 * `2026-07-15  Next.js 15.1 での挙動変更を追記` のように
 * 1行1件で書かれたものを想定する。日付で始まらない行は無視する
 * （見出しやメモを混ぜても表示が壊れないようにするため）。
 */
function parseChangelog(text: string): ChangelogEntry[] {
  return text
    .split('\n')
    .map((line) => line.trim().match(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2})\s+(.+)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ date: m[1].replace(/\//g, '-'), description: m[2].trim() }))
    // 新しい順に並べる。書き手が古い順に書いていても表示は揃う
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * 本文に heading_1（= h2）が1つも無い記事の見出しを1段上げる（#599）。
 *
 * heading_1 を h2、heading_2 を h3 に変換しているので、heading_2 から書き始めた記事は
 * ページの見出しが「h1（記事タイトル）→ h3」になり、h2 が抜ける。スクリーンリーダーで
 * 見出しを順にたどると階層が1段飛ぶ。そうした記事だけ heading_2 を h2、heading_3 を h3 にする。
 * heading_1 を使っている記事は今のまま変えない。
 *
 * コードブロックの中の `##` は見出しではないので、フェンスの内側の行には触れない。
 */
export function promoteHeadingsWithoutH2(markdown: string): string {
  const lines = markdown.split('\n');
  const fence = /^\s*```/;
  let inCode = false;
  let hasH2 = false;
  let hasLower = false;
  for (const line of lines) {
    if (fence.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (/^\s*## /.test(line)) hasH2 = true;
    else if (/^\s*#{3,4} /.test(line)) hasLower = true;
  }
  if (hasH2 || !hasLower) return markdown;

  inCode = false;
  return lines
    .map((line) => {
      if (fence.test(line)) {
        inCode = !inCode;
        return line;
      }
      if (inCode) return line;
      return line.replace(/^(\s*)#(#{2,3}) /, '$1$2 ');
    })
    .join('\n');
}

// NotionのページからBlog型に変換
async function pageToBlog(page: any, fetchBody: boolean = false): Promise<Blog> {
  const props = page.properties;

  const title = richTextToPlain(props.Title?.title || []);
  const slug = richTextToPlain(props.Slug?.rich_text || []);
  const categoryName = props.Category?.select?.name || '';
  const tags = (props.Tags?.multi_select || []).map((t: any) => pageToTag(t.name));
  const eyecatchUrl = props.Eyecatch?.url || page.cover?.external?.url || page.cover?.file?.url || '';
  const ogpDescription = richTextToPlain(props['OGP Description']?.rich_text || []) || '';
  const seoTitle = richTextToPlain(props['SEO Title']?.rich_text || []).trim();
  const createdDate = props.Created?.date?.start || page.created_time;
  const id = slug || page.id.replace(/-/g, '');

  // 「この記事でわかること」と更新履歴。連載と同じく、プロパティが未作成の
  // データベースでも落ちないよう全て省略可能に扱う。
  // 書き手が埋めていない記事はこれまで通りの表示になる。
  // 行頭の箇条書き記号だけを剥がす。`-` / `*` は後ろに空白がある場合のみ記号とみなす。
  // `\s*` にすると `--spawn=worktree` のような行の1本目のハイフンまで 食われる
  // （`・` は「・項目」と空白なしで書くのが普通なので、こちらは空白を必須にしない）。
  const summary = richTextToPlain(props.Summary?.rich_text || [])
    .split('\n')
    .map((line: string) => line.replace(/^(?:[-*]\s+|・\s*)/, '').trim())
    .filter(Boolean);
  const prerequisites = richTextToPlain(props.Prerequisites?.rich_text || []).trim();
  const changelog = parseChangelog(richTextToPlain(props.Changelog?.rich_text || []));

  // 連載。プロパティが未作成のデータベースでも落ちないよう、全て省略可能に扱う。
  const seriesName = (props.Series?.select?.name || '').trim();
  const seriesOrder = typeof props.SeriesOrder?.number === 'number' ? props.SeriesOrder.number : 0;

  // CI が書き戻す値。プロパティが未作成・未計算の記事では undefined / last_edited_time に落とす
  const readingMinutes =
    typeof props.ReadingTime?.number === 'number' && props.ReadingTime.number > 0 ? props.ReadingTime.number : undefined;
  const updatedAt: string = props.ContentUpdated?.date?.start || page.last_edited_time;

  let body = '';
  if (fetchBody) {
    body = promoteHeadingsWithoutH2(await blocksToMarkdown(page.id));
  }

  const createdAt = new Date(createdDate).toISOString();

  return {
    id,
    pageId: page.id,
    title,
    body,
    ogpDescription: ogpDescription || undefined,
    seoTitle: seoTitle || undefined,
    summary: summary.length > 0 ? summary : undefined,
    prerequisites: prerequisites || undefined,
    changelog: changelog.length > 0 ? changelog : undefined,
    eyecatch: eyecatchUrl ? { url: eyecatchUrl, width: 1200, height: 630 } : undefined,
    category: categoryName ? pageToCategory(categoryName) : undefined,
    tags,
    series: seriesName ? { name: seriesName, order: seriesOrder } : undefined,
    readingMinutes,
    createdAt,
    updatedAt,
    lastEditedAt: page.last_edited_time,
    publishedAt: createdAt,
    revisedAt: updatedAt,
  };
}

// ブログ一覧を取得
// cache() で同一リクエスト内のみメモ化する。
// 以前はモジュールスコープの変数に貯めていたが、Cloudflare Workers の isolate は
// 複数リクエストで再利用されるため、生きている isolate では古い一覧が返り続けていた。
// `retryWaitCapMs` は引数なので cache() のメモ化はその値ごとに効く。
// 同じリクエスト内で違う値を混ぜて呼ばない限り、往復の回数は今までどおり1回。
export const getList = cache(async (retryWaitCapMs?: number) => {
  const allPages: any[] = [];
  let cursor: string | undefined;

  do {
    const body: any = {
      page_size: 100,
      filter: { property: 'Status', select: { equals: 'Published' } },
      // Created は日付だけなので、同じ日に公開した記事の並びが Notion 任せになる。
      // ページの作成日時を第2キーにして順番を固定する
      sorts: [
        { property: 'Created', direction: 'descending' },
        { timestamp: 'created_time', direction: 'descending' },
      ],
    };
    if (cursor) body.start_cursor = cursor;
    const response: any = await notionFetch(`/databases/${DATABASE_ID}/query`, { method: 'POST', body, retryWaitCapMs });
    allPages.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);

  const contents = orderSeriesWithinSameDay(await Promise.all(allPages.map((page) => pageToBlog(page, false))));

  return { contents, totalCount: contents.length, offset: 0, limit: contents.length };
});

// 同じ日に公開した連載の記事は、作成日時の新しい順だと最終話が先頭に来てしまう。
// 「公開日 × 連載名」が同じ記事同士だけ、占めている位置の中で SeriesOrder の昇順
// （第1話が上）に並べ替える。ほかの記事の位置と日付をまたぐ順番は動かさない。
// SeriesOrder が未設定（0）の記事が混ざる組は、並べようがないのでそのままにする。
export function orderSeriesWithinSameDay<T extends { createdAt: string; series?: { name: string; order: number } }>(
  posts: T[],
): T[] {
  const groups = new Map<string, number[]>();
  posts.forEach((post, i) => {
    if (!post.series) return;
    const key = `${post.createdAt}\u0000${post.series.name}`;
    const indices = groups.get(key);
    if (indices) indices.push(i);
    else groups.set(key, [i]);
  });

  const result = posts.slice();
  groups.forEach((indices) => {
    if (indices.length < 2) return;
    const members = indices.map((i) => posts[i]);
    if (members.some((post) => !post.series?.order)) return;
    members.sort((a, b) => a.series!.order - b.series!.order);
    indices.forEach((pos, k) => {
      result[pos] = members[k];
    });
  });
  return result;
}

// ブログの詳細を取得 (slugで検索)
// generateMetadata と本体の両方から呼ばれるため、メモ化しないとNotion APIを2往復する
export const getDetail = cache(async (slug: string) => {
  // まずSlugプロパティで検索
  const response = await notionFetch(`/databases/${DATABASE_ID}/query`, {
    method: 'POST',
    body: { filter: { property: 'Slug', rich_text: { equals: slug } } },
  });

  // 一覧は Published だけに絞っているが、ここで絞らないと Draft も URL を知っていれば
  // 誰でも読めてしまう（slug を推測するか、page ID を知っていれば届く）。
  // 見つからなかった場合と区別せず 404 にする。
  if (response.results.length === 0) {
    // Slugが見つからない場合はNotionのpage IDで検索する。
    // UUID の形でないものは API に渡さない。`/pages/${slug}` に `../` などが
    // 混ざると、Notion API の別のエンドポイントを叩けてしまう。
    if (!isNotionId(slug)) throw new Error(`Blog not found: ${slug}`);
    let page: any;
    try {
      page = await notionFetch(`/pages/${slug}`);
    } catch {
      throw new Error(`Blog not found: ${slug}`);
    }
    if (!isPublishedArticlePage(page)) throw new Error(`Blog not found: ${slug}`);
    return pageToBlog(page, true);
  }

  const page = response.results.find(isPublishedArticlePage);
  if (!page) throw new Error(`Blog not found: ${slug}`);
  return pageToBlog(page, true);
});

// データベースのスキーマ（タグ・カテゴリの選択肢）を取得
// getTagList / getCategoryList / それぞれのDetail から呼ばれるので、
// メモ化しないと1ページの描画で同じスキーマを4回取りに行くことになる
const getDatabaseSchema = cache(async (retryWaitCapMs?: number) =>
  notionFetch(`/databases/${DATABASE_ID}`, { retryWaitCapMs }));

// タグ一覧を取得
export const getTagList = cache(async (retryWaitCapMs?: number) => {
  const db = await getDatabaseSchema(retryWaitCapMs);
  const options = (db.properties as any).Tags?.multi_select?.options || [];

  const contents: Tag[] = options.map((opt: any) => pageToTag(opt.name));
  return { contents, totalCount: contents.length, offset: 0, limit: contents.length };
});

// タグの詳細を取得
export const getTagDetail = async (tagId: string) => {
  const { contents } = await getTagList();
  const decoded = decodeURIComponent(tagId);
  const tag = contents.find((t) => t.id === decoded || t.id === tagId);
  if (!tag) throw new Error(`Tag not found: ${tagId}`);
  return tag;
};

// カテゴリ一覧を取得
export const getCategoryList = cache(async (retryWaitCapMs?: number) => {
  const db = await getDatabaseSchema(retryWaitCapMs);
  const options = (db.properties as any).Category?.select?.options || [];

  const contents: Category[] = options.map((opt: any) => pageToCategory(opt.name));
  return { contents, totalCount: contents.length, offset: 0, limit: contents.length };
});

// カテゴリの詳細を取得
export const getCategoryDetail = async (categoryId: string) => {
  const { contents } = await getCategoryList();
  const decoded = decodeURIComponent(categoryId);
  const category = contents.find((c) => c.id === decoded || c.id === categoryId);
  if (!category) throw new Error(`Category not found: ${categoryId}`);
  return category;
};
