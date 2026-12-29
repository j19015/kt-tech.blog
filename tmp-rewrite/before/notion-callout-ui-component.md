# 【実装】Notion calloutブロックをNext.jsでカラフルなUIコンポーネントとして表示する

- URL: https://kt-tech.blog/blogs/notion-callout-ui-component
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Notion, Next.js, TypeScript

## この記事でわかること

- Notion の callout が Markdown 変換でただの引用になってしまう問題と、その回避
- HTML を直接埋めずにプレースホルダーを介させる理由
- Notion の全色 + ダークモードに対応する CSS の当て方
- quote ブロックも同じ UI に寄せて見た目を揃える方法

## 前提

Notion API でブロックを取得して Markdown に変換する実装がすでにあること。markdown-it などの変換器を使っている前提です。

> <strong>概要</strong>: NotionのcalloutブロックをNext.jsブログで色分けされたリッチなUIボックスとして表示したくて、その実装方法をまとめました。Blocks→Markdown→HTML変換の途中でcalloutが消えてしまう問題があったので、プレースホルダー方式でなんとか解決しています。

## はじめに

Notion で記事を書くとき、自分は callout ブロックを結構多用していて、大事なところを目立たせるのに使っています。なのでブログ側でも同じように色分けされたボックスで見せたかったんですが、<strong>Notion Blocks → Markdown → HTML の変換過程で callout の情報が失われてしまう</strong>問題がありました。

---

## 1. 問題: Blocks→Markdown変換でcalloutが消える

### 現象

Notion APIから取得したブロックデータをMarkdownに変換すると、calloutブロックがただのblockquote（`> `）になってしまいます。

### Notionでの表示

calloutブロックには、下記のようにアイコンと背景色の情報があります。

```json
{
  "type": "callout",
  "callout": {
    "icon": { "type": "emoji", "emoji": "💡" },
    "color": "green_background",
    "rich_text": [{ "plain_text": "これは重要なTipsです" }]
  }
}
```

### 一般的なMarkdown変換後

```markdown
> これは重要なTipsです
```

アイコンと色の情報がきれいに消えて、ただのblockquoteになってしまいます...。

## 2. 解決策: 3段階変換

全体の変換フローは下記の3段階です。

```text
Notion Blocks → :::calloutマーカー付きMarkdown → プレースホルダー → 最終HTML
```

### なんで直接HTMLを埋め込まないの？

Markdown→HTML変換（markdown-it）の途中で、Markdown内に直接書いたHTMLタグが除去されたりエスケープされたりすることがあるんですよね。なので、変換前に一旦プレースホルダーに置き換えて、変換後にHTMLに戻す方式にしています。

## 3. Blocks→Markdown: calloutマーカー形式で出力

### blocksToMarkdown関数のcallout処理

```typescript
function blocksToMarkdown(blocks: Block[]): string {
  return blocks.map(block => {
    switch (block.type) {
      case 'callout': {
        const icon = block.callout.icon?.emoji || '💡';
        const color = block.callout.color || 'default';
        const text = richTextToMarkdown(block.callout.rich_text);
        return `:::callout{icon="${icon}" color="${color}"}\n${text}\n:::`;
      }
      // ... 他のブロックタイプ
    }
  }).join('\n\n');
}
```

### 出力されるMarkdown

```markdown
> **Tips**
>
> これは重要なTipsです
```

## 4. プレースホルダー変換

### markdownToHtml前にプレースホルダーに置換

```typescript
type CalloutData = {
  icon: string;
  color: string;
  content: string;
};

function replaceCalloutsWithPlaceholders(markdown: string): {
  markdown: string;
  callouts: Map<string, CalloutData>;
} {
  const callouts = new Map<string, CalloutData>();
  let index = 0;
  
  const replaced = markdown.replace(
    /:::callout\{icon="([^"]*)"\s+color="([^"]*)"\}\n([\s\S]*?)\n:::/g,
    (_, icon, color, content) => {
      const placeholder = `CALLOUT_PLACEHOLDER_${index++}`;
      callouts.set(placeholder, { icon, color, content });
      return placeholder;
    }
  );
  
  return { markdown: replaced, callouts };
}
```

### markdownToHtml後にHTMLに復元

```typescript
function restoreCallouts(html: string, callouts: Map<string, CalloutData>): string {
  let result = html;
  
  callouts.forEach((data, placeholder) => {
    // プレースホルダーがpタグで囲まれている場合も考慮
    const regex = new RegExp(`(<p>)?${placeholder}(</p>)?`, 'g');
    const calloutHtml = `
      <div class="callout callout-${data.color}">
        <span class="callout-icon">${data.icon}</span>
        <div class="callout-content">${data.content}</div>
      </div>`;
    result = result.replace(regex, calloutHtml);
  });
  
  return result;
}
```

### 全体の処理フロー

```typescript
// ページコンポーネントでの使用
const markdownBody = blocksToMarkdown(blocks);

// Step 1: calloutをプレースホルダーに置換
const { markdown, callouts } = replaceCalloutsWithPlaceholders(markdownBody);

// Step 2: Markdown → HTML変換
const htmlContent = markdownToHtml(markdown);

// Step 3: プレースホルダーをcallout HTMLに復元
const finalHtml = restoreCallouts(htmlContent, callouts);
```

## 5. CSS: カテゴリ別カラーとダークモード対応

### 基本スタイル

```css
.callout {
  display: flex;
  gap: 12px;
  padding: 16px 20px;
  border-radius: 8px;
  margin: 16px 0;
  border-left: 4px solid;
}

.callout-icon {
  font-size: 1.4em;
  flex-shrink: 0;
}

.callout-content {
  flex: 1;
  line-height: 1.7;
}
```

### Notionカラー全色定義

```css
/* ブルー系 */
.callout-blue_background {
  background-color: #e7f3fe;
  border-left-color: #2196f3;
}

/* グリーン系 */
.callout-green_background {
  background-color: #e8f5e9;
  border-left-color: #4caf50;
}

/* イエロー系 */
.callout-yellow_background {
  background-color: #fff8e1;
  border-left-color: #ff9800;
}

/* レッド系 */
.callout-red_background {
  background-color: #ffebee;
  border-left-color: #f44336;
}

/* パープル系 */
.callout-purple_background {
  background-color: #f3e5f5;
  border-left-color: #9c27b0;
}

/* ピンク系 */
.callout-pink_background {
  background-color: #fce4ec;
  border-left-color: #e91e63;
}

/* オレンジ系 */
.callout-orange_background {
  background-color: #fff3e0;
  border-left-color: #ff5722;
}

/* グレー系（デフォルト） */
.callout-gray_background,
.callout-default {
  background-color: #f5f5f5;
  border-left-color: #9e9e9e;
}
```

### ダークモード対応

```css
[data-theme='dark'] .callout-blue_background {
  background-color: #1a2733;
  border-left-color: #64b5f6;
}

[data-theme='dark'] .callout-green_background {
  background-color: #1a2e1a;
  border-left-color: #81c784;
}

[data-theme='dark'] .callout-yellow_background {
  background-color: #2e2a1a;
  border-left-color: #ffb74d;
}

[data-theme='dark'] .callout-red_background {
  background-color: #2e1a1a;
  border-left-color: #e57373;
}

[data-theme='dark'] .callout-purple_background {
  background-color: #261a2e;
  border-left-color: #ba68c8;
}

[data-theme='dark'] .callout-pink_background {
  background-color: #2e1a22;
  border-left-color: #f06292;
}

[data-theme='dark'] .callout-orange_background {
  background-color: #2e221a;
  border-left-color: #ff8a65;
}

[data-theme='dark'] .callout-gray_background,
[data-theme='dark'] .callout-default {
  background-color: #2a2a2a;
  border-left-color: #757575;
}
```

## 6. quoteブロックもcallout UIで統一

Notionのquote（引用）ブロックもcalloutと同じUIで表示して、見た目を揃えました。

```typescript
case 'quote': {
  const text = richTextToMarkdown(block.quote.rich_text);
  const color = block.quote.color || 'default';
  // quoteもcalloutマーカーで出力（アイコンは引用符）
  return `:::callout{icon="💬" color="${color}"}\n${text}\n:::`;
}
```

---

## Tips

> <strong>Tip 1</strong>: markdownToHtmlの中でHTMLタグが消える（エスケープされる）ので、プレースホルダー方式はほぼ必須だと思います。直接HTMLを埋め込む方法は、markdown-itの設定次第で動かないことがあります

> <strong>Tip 2</strong>: Notionのcalloutカラーは `{色}_background` 形式（例: `green_background`）。`_background`なしのカラー名はテキスト色のことで、背景色とは別物です（地味に紛らわしい）

> <strong>Tip 3</strong>: callout内にインラインコード（ ` ）や太字（）が含まれる場合、`content`をmarkdownToHtmlで別途変換すると見栄えが良くなる

> <strong>Tip 4</strong>: CSSの色値はNotionの公式カラーに合わせておくと、Notionで見たときとだいたい同じ見た目になります。Notion Web版のDevToolsで実際のRGB値を見るのが確実です

## まとめ

- そもそもの問題は、Notion Blocks → Markdown変換で<strong>calloutの情報が失われる</strong>こと
- <strong>`:::callout`</strong><strong>マーカー形式</strong>でMarkdownに出して、<strong>プレースホルダー方式</strong>でHTML変換を通す
- CSSで<strong>Notionの全8色 + ダークモード</strong>に対応して、左ボーダーラインで見分けやすくした（今は後日談の通り全周ボーダーです）
- <strong>quoteブロックもcallout UIに統一</strong>して、記事全体の見た目を揃えた
- プレースホルダー方式は、他のカスタムブロック（embed, bookmark とか）にも割とそのまま使えると思います

> **メモ**
>
> <strong>後日談：見た目はその後変えました。</strong>この記事では「左に 4px のカラーバー + 淡い背景色」にしていたんですが、記事中に callout が並ぶと<strong>左端の色帯が強すぎて本文がぶつ切りになる</strong>感じに見えてしまって...。今は<strong>左バーをやめて全周 1px のボーダー</strong>にして、背景色ももっと低彩度に落としています。仕組み（プレースホルダー方式）はそのままで、<strong>CSS だけ差し替えました</strong>。変換ロジックと見た目を分けておくと、こういう調整が楽なのでおすすめです。

## 参考リンク

- [Notion API: Callout block](<https://developers.notion.com/reference/block#callout>)
- [markdown-it](<https://github.com/markdown-it/markdown-it>)
- [Notion APIでブログシステムを構築する（別記事）](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>)
- [Notionに1行書くだけでSVG図解を出す（別記事・同じプレースホルダー方式の応用）](<https://kt-tech.blog/blogs/notion-blog-svg-figure-pipeline>)
