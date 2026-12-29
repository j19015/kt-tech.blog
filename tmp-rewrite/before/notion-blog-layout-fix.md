# 【トラブルシューティング】Notionブログのレイアウト崩れ対策 — callout・コードブロック・目次の罠

- URL: https://kt-tech.blog/blogs/notion-blog-layout-fix
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-21
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Notion, Next.js

## この記事でわかること

- callout の中のリストがバラバラになる原因（子ブロックとして別に入っている）
- 連続したコードブロックがくっつく問題
- [toc] が本文に残る問題と、整形後の HTML に正規表現を当ててはいけない理由
- callout のアイコンと本文の絵文字が二重になる件

## 前提

Notion API を CMS にしてブログを運用していること。

> <strong>概要</strong>: Notion APIをCMSにしてブログを運用していて遭遇したレイアウト崩れの原因と対策です。calloutの子ブロック問題、連続コードブロック、[toc]残り、絵文字の重複の4つの罠と、その直し方をまとめました。

## はじめに

Notion 上ではきれいに見えている記事が、ブログに出すとなぜかレイアウトが崩れる...。調べてみると、Notion API のブロック構造のクセをわかっていないと直せない問題が 4 つありました。

## 1. callout/quoteの子ブロック問題

### 症状

Notionで1つのcalloutの中にリストを書いたのに、ブログだと項目ごとにバラバラのcalloutとして表示されていました。

### 原因

Notion APIだと、callout/quoteの中のリスト項目は<strong>子ブロック</strong>として別に入っているんですよね。なので`rich_text`だけ取ってきてもリストは入っていません。

### 対策

`has_children`を見て、子ブロックを再帰で取ってくるようにしました。

```typescript
if (block.has_children) {
  const children = await notionFetch(
    `/blocks/${block.id}/children`
  );
  for (const child of children.results) {
    if (child.type === 'bulleted_list_item') {
      childContent += `\n- ${richTextToMarkdown(
        child.bulleted_list_item.rich_text
      )}`;
    }
  }
}
```

## 2. 連続コードブロックの間隔

### 症状

2つのコードブロックがくっついて表示されていました。

### 原因

単純にpre要素にmarginがなかっただけでした(笑)。

### 対策

CSSで`.znc pre { margin: 1.5rem 0; }`を足しました。あと、Notionの記事側でも、コードブロックが続くときは間に説明の文を入れる、というルールにしています。

## 3. [toc] テキスト残り

### 症状

記事内に `[toc]` や `"[toc]"` がそのまま表示されていました。

### 当時の対策

最初は HTML を作ったあとに正規表現で消していました。

```typescript
processedHtml = processedHtml
  .replace(/<p>\s*\[toc\]\s*<\/p>/gi, '')
  .replace(/"\[toc\]"/gi, '')
  .replace(/\[toc\]/gi, '');
```

> **重要**
>
> <strong>このやり方、あとで事故りました。</strong>完成した HTML 全体に正規表現を当てているので、<strong>コードブロックの中に書いた </strong><strong>`[toc]`</strong><strong> まで消えます</strong>。要は「この記法を説明する記事」が書けなくなるんですよね。
>
> 今は <strong>HTML にする前の段階で、ブロック単位で判定</strong>しています。「段落ブロックで、中身が `[toc]` だけなら落とす」にしておけば、コードブロックには一切触らずに済みます。
>
> <strong>教訓</strong>: 整形したあとの文字列に正規表現を当てると、「その文字列をわざと書いた箇所」と区別がつきません。<strong>構造が残っている段階で処理する</strong>のが安全だと思います。

## 4. callout絵文字重複

### 症状

calloutのアイコンと、テキストの中の絵文字が両方表示されていました(絵文字が2個並ぶ)。

### 対策

テキストの先頭の絵文字を正規表現で消しています。

```typescript
let cleanText = text.replace(
  /^[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}]+\s*/u,
  ''
).trim();
```

## Tips

> **Tips**
>
> Notion の callout/quote の子ブロックは `has_children` で検出できる

> **Tips**
>
> 記事化スキルにフォーマットのルールを足しておくと、同じ崩れがまた起きにくいです

> **Tips**
>
> 全記事をまとめてチェックするスクリプトを用意しておくと地味に便利です

## 参考リンク

- [Notion API - Block children](<https://developers.notion.com/reference/get-block-children>)
- [Notion calloutブロックをNext.jsでカラフルUIにする（別記事）](<https://kt-tech.blog/blogs/notion-callout-ui-component>)
- [Notion APIでブログシステムを構築する（別記事）](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>)

## まとめ

- Notion API のブロック構造のクセを知っておくのが大事
- callout/quote の子ブロックは再帰取得が必要
- <strong>整形後の HTML に正規表現を当てない</strong>。ブロック構造が残っている段階で処理する
- コード側で消すだけじゃなく、記事の書き方のルールも決めておく
