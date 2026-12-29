# Notionに1行書くだけでSVG図解を出す — ヘッドレスCMSブログの図解パイプライン

- URL: https://kt-tech.blog/blogs/notion-blog-svg-figure-pipeline
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-08-13
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Notion, TypeScript, React

## この記事でわかること

- PNG / Mermaid / 生 HTML / 独自記法の 4 つを比べて、ダークモード追従を決め手に選んだ理由
- Notion の本文に置いた 1 行を、プレースホルダー経由で SVG に差し替える実装（3 ファイル・依存ゼロ）
- SVG に色を直書きせず、CSS 変数と currentColor でライト／ダークに追従させる方法
- 記法自体を記事で紹介できなくなる罠など、実際に踏んだハマりどころ 4 つ

## 前提

Next.js（App Router）で Notion をヘッドレスCMSにしていること。本文を Markdown に変換して markdown-it で HTML 化する構成を想定していますが、「本文に印を置いて後から差し替える」考え方は他の CMS でも同じです。

記事に図解を入れたくなりました。文章だけだと伝わりにくい「ものの仕組み」を説明するとき、図が1枚あるだけで一気にわかりやすくなるんですよね。

ただ、このブログはNotionをヘッドレスCMSにしてます。本文はNotion→Markdown→HTMLと変換されてから表示されるので、「図を入れる」と一口に言っても置き場所に困るんですよね。結論から言うと、<strong>記事側には1行だけ書いて、SVG本体はリポジトリで管理する</strong>形に落ち着きました。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - Notionの本文に `:::figure` の1行を書くと、そこにSVG図解が入る仕組みを作る
> - 図の色はCSS変数に任せ、ブログのライト／ダーク切り替えにそのまま追従させる
> - 実装は3ファイル。新しい依存はゼロ

## なぜ画像ではなくSVGなのか

最初に考えたのは、図をPNGで作ってR2に置いて、Notionに画像として貼るやり方です。アイキャッチでもうやってるので、追加の実装がいりません。でも、これには結構致命的な問題がありました。

| 方法 | テーマ切替 | 修正のしやすさ | 導入コスト |
| --- | --- | --- | --- |
| PNGをR2に置く | ✕ 白背景が浮く | ✕ 作り直し→再アップ | ◎ 既存の仕組み |
| Mermaid（導入済み） | △ テーマ設定が別体系 | ◎ テキストで直せる | ◎ 導入済み |
| 本文に生HTML | ◎ currentColorが使える | ✕ Notionに長大なSVGを貼るのは苦痛 | ◎ 不要 |
| 独自記法（採用） | ◎ CSS変数で完全追従 | ◎ コードとしてGit管理 | △ 実装が少しいる |

決め手は<strong>ダークモード</strong>でした。このブログはnext-themesでライト／ダークを切り替えられるんですが、PNGの図を貼るとダーク背景の中でそこだけ真っ白に光ります(眩しい)。図を2枚作るのも、あとでラベルを1文字直すたびに作り直すのも、正直やってられないです。

インラインSVGなら `currentColor` やCSS変数が使えるので、<strong>テーマ追従はタダ</strong>です。なので、あとはSVGをどこに置くかだけが問題でした。

ちなみに、このブログにはもうMermaidが入ってます。フロー図やシーケンス図みたいに<strong>型のある図はMermaidで書くほうが速い</strong>ので、そこは住み分けです。今回作るのは、2つのやり方を並べて差を見せるとか、矢印の横に注釈を置くとか、<strong>Mermaidの文法に乗らない図</strong>のための逃げ道という感じです。

## 基本の形

本文にSVGを直接書かずに、<strong>印だけ置いてあとで差し替える</strong>という形にしました。Notionには下記のように書きます。

```javascript
:::figure{id="my-diagram"}
```

この1行だけです。SVG本体は `src/figures/index.ts` に置いておきます。

なんで直接書かないのかというと、このブログはmarkdown-itを `html: true` で使ってるので、理屈の上では生SVGも通るんです。でも実際には、① Notionのエディタで数十行のSVGを扱うのがつらい、② Markdownの整形で壊れるかもしれない、③ 図の差分がGitに残らない、と三拍子揃ってダメでした。

処理の流れは下記です。

> 図: SVG は markdown-it を通さない。プレースホルダーに退避しておき、本文が HTML になったあとで差し戻す。これで整形に壊されず、色だけ CSS 変数に委ねられる。（図は記事ページで表示しています）

## 実装

### 1. 図の定義（src/figures/index.ts）

idで引ける辞書にするだけです。Edge Runtimeで動かす必要があるので、ファイル読み込みじゃなくてモジュールに直書きしてます。

```typescript
export type Figure = {
  /** 図の下に出る説明。 */
  caption: string;
  /** SVG 本体。読み上げ用の説明は svg の aria-label に書く。 */
  svg: string;
};

export const figures: Record<string, Figure> = {
  'my-diagram': {
    caption: '図の下に出る説明文。',
    svg: `<svg viewBox="0 0 720 300" role="img" aria-label="...">...</svg>`,
  },
};

export const FIGURE_PATTERN = /^:::figure\{id="([^"]+)"\}[ \t]*$/gm;

export function renderFigure(id: string): string | null {
  const fig = figures[id];
  if (!fig) return null;
  return `<figure class="figure"><div class="figure-scroll">${fig.svg}</div><figcaption>${fig.caption}</figcaption></figure>`;
}
```

### 2. 本文に差し込む（blogs/[blogId]/page.tsx）

このブログにはもともと `:::callout` の独自記法があったので、全く同じやり方に揃えました。ポイントは<strong>SVGをmarkdown-itに通さない</strong>ことです。

```typescript
// 図解マーカーをプレースホルダーに退避
const figureMap = new Map<string, string>();
let figureIndex = 0;
const bodyWithFigures = bodyPreprocessed.replace(
  FIGURE_PATTERN,
  (marker: string, id: string) => {
    const figureHtml = renderFigure(id);
    if (!figureHtml) return marker; // 未定義のidはマーカーを残す
    const placeholder = `FIGURE_PLACEHOLDER_${figureIndex++}`;
    figureMap.set(placeholder, figureHtml);
    return placeholder;
  }
);

const html = md.render(bodyWithFigures);

// レンダリング後にSVGを差し戻す
let processedHtml = html;
figureMap.forEach((figureHtml, placeholder) => {
  processedHtml = processedHtml.replace(
    new RegExp(`<p>${placeholder}</p>|${placeholder}`, 'g'),
    figureHtml
  );
});
```

`<p>PLACEHOLDER</p>` と裸の両方を見てるのは、markdown-itが単独行を段落で包んじゃうからです。`<figure>` を `<p>` の中に入れると不正なHTMLになるので、段落ごと置き換えてます。

### 3. 色を外に出す（styles/markdown.css）

ここが一番のポイントです。<strong>SVGの中に色を直書きしない</strong>。意味のある色はクラスにして、値はCSS変数で渡します。

```css
.znc .figure {
  --fig-allow: #0b6355;
  --fig-deny: #9b3226;
  --fig-accent: #9a5d06;
}
.dark .znc .figure {
  --fig-allow: #52bfa9;
  --fig-deny: #e08578;
  --fig-accent: #dfa455;
}

.znc .figure .fig-t-allow { fill: var(--fig-allow); }
.znc .figure .fig-s-allow { stroke: var(--fig-allow); }

/* 狭い画面では縮めず横スクロール（文字が潰れないように） */
.znc .figure-scroll { overflow-x: auto; }
.znc .figure svg { width: 100%; min-width: 540px; height: auto; }
```

図の本体は `fill="currentColor"` で書いておけば、本文の文字色をそのまま引き継ぎます。意味のある色（危険・安全・強調）だけクラスにしておけば、テーマ切替は勝手に付いてきます。これは割と気持ちいい。

## ハマったところ

### Notionでは波括弧をエスケープする

Notion-flavored Markdownだと `{...}` がブロックの属性指定に使われてます。なのでMCP経由でページを作るときは `:::figure\{id="..."\}` みたいにバックスラッシュで逃がします。Notion上では普通のテキストとして保存されるので、ブログ側はそのまま受け取れます。

### 記法自体を記事で紹介できなくなる

最初は `/:::figure\{id="([^"]+)"\}/g` で書いてたんですが、これだと<strong>この記事自体が書けない</strong>んですよね...笑 説明のために書いた記法が全部図に化けちゃうので。

行頭・行末アンカー付き（`^...$` と `m` フラグ）にして<strong>独立した1行だけ</strong>を対象にして、さらに未定義のidはマーカーをそのまま残すようにしました。おかげで文中の引用は無事ですし、idをタイポしたときに黙って図が消える事故も防げます。

### meta descriptionにマーカーが混ざる

`generateMetadata` で本文を平文にしてるので、そっちでもマーカーを消しておきます。忘れるとOGPの説明文に `figure{id=...}` が出てきちゃいます。

### スマホで潰れる

viewBoxで縮めると図の中の11pxの文字が5px相当になって、読めません。`min-width` を付けて横スクロールに逃がすのが現実的でした（既存のテーブルも同じ考え方で処理してます）。

## 使い心地

記事を書くときの手順は下記のようになりました。

1. `src/figures/index.ts` に図を追加する（idとcaptionとSVG）
1. Notionの本文の入れたい位置に `:::figure` の1行を置く
1. 終わり

図の修正はコードの修正なので、差分がレビューできます。ラベルを1文字直したいときに画像を作り直さなくていいのは地味に便利です。

一方で、図を追加するのにデプロイが必要になりました。記事をNotionだけで完結させたい人には向いてないと思います。そこはトレードオフで、<strong>図を「コンテンツ」じゃなく「コンポーネント」として扱う</strong>と決めた結果です。

次は、よく使う形（比較・フロー・階層）をヘルパーにして、SVGを手書きしなくて済むようにしたいなと思ってます。

## 参考リンク

- [markdown-it](<https://github.com/markdown-it/markdown-it>)
- [MDN: SVG の currentColor](<https://developer.mozilla.org/ja/docs/Web/CSS/color_value#currentcolor_%E3%82%AD%E3%83%BC%E3%83%AF%E3%83%BC%E3%83%89>)
- [next-themes](<https://github.com/pacocoursey/next-themes>)

同じ「Notion の本文に独自記法を置いて差し替える」やり方は、callout でも使ってます。土台になってる Notion → Next.js の仕組み自体は下記です。

- [Notion calloutブロックをNext.jsでカラフルなUIコンポーネントとして表示する](<https://kt-tech.blog/blogs/notion-callout-ui-component>)
- [Notion API でブログシステムを作る](<https://kt-tech.blog/blogs/notion-api-blog-system-nextjs>)
- [Notionブログのレイアウト崩れ対策 — callout・コードブロック・目次の罠](<https://kt-tech.blog/blogs/notion-blog-layout-fix>)
