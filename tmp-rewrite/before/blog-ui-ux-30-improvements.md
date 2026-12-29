# 【実装】ブログのUI/UXを30項目以上改善した全記録 — Zenn/Qiita/dev.toを参考に

- URL: https://kt-tech.blog/blogs/blog-ui-ux-30-improvements
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-21
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, TypeScript, React

## この記事でわかること

- Zenn / Qiita / DEV Community を並べて見て洗い出した UI/UX の差
- コードブロックをライト/ダーク両対応にする CSS の分け方
- 読了時間・前後ナビ・画像拡大など、DB なしで入れられる機能
- RSS / OGP 動的生成 / PWA の導入

## 前提

Next.js でブログを運用していること。CSS を自分で書けると進めやすいです。

> <strong>概要</strong>: Zenn/Qiita/`dev.to`の3サイトを見比べて、50件以上出てきた改善候補からDB不要のものを30件以上実装しました。コードブロックのライト/ダーク対応から、RSS、OGP動的生成、PWAまで色々入れています。

## はじめに

個人の技術ブログを主要プラットフォームと並べてみて、UI/UXの差を埋めていった記録です。

## 1. コードブロックのライト/ダーク対応

元々は`github-dark-dimmed`テーマしか入れてなくて、ライトモードでもコードブロックだけ暗い背景のままでした。なのでCSSの`.dark`プレフィックスでテーマを分けています。

```css
/* Light: GitHub Light */
.hljs { color: #24292e; background: #f6f8fa; }
.hljs-keyword { color: #d73a49; }
```

ダークモード用は下記です。

```css
/* Dark: GitHub Dark Dimmed */
.dark .hljs { color: #adbac7; background: #22272e; }
.dark .hljs-keyword { color: #f47067; }
```

ちなみにCopyボタンはDOM操作でpreタグに差し込んでいて、言語ラベルはCSSの`::before`で自動で出すようにしました。

## 2. サイドバーSP対応

SPではgrid-cols-2のグリッドに変えました。最新記事は横スクロールのカード、カテゴリ/アーカイブは2カラムの横並びにして、タグは15件以上あったら折りたたむようにしています。

## 3. 記事詳細の機能追加

- <strong>読了時間</strong>: 文字数/600で計算
- <strong>更新日表示</strong>: createdAtとupdatedAtが異なる場合に表示
- <strong>前/次ナビ</strong>: allPostsからindex計算
- <strong>画像lightbox</strong>: クリックで全画面拡大
- <strong>著者カード</strong>: 記事末にプロフィール表示
- <strong>はてブ/Pocket</strong>: シェアボタンに追加

## 4. SEO・アクセシビリティ

RSSフィード、OGP動的生成、PWA、スキップナビ、フォーカスリング、テキスト選択色あたりを追加しました。

## 5. その他

あとは検索ハイライト、NEWバッジ、見出しアンカー、外部リンクアイコン、Aboutのタイムラインとか、細かいものを色々入れています。

## Tips

> **Tips**
>
> <strong>DB 不要の機能だけでも、割とちゃんとしたブログになります。</strong>いいねやコメントみたいな「保存が必要な機能」を後回しにするだけで、実装コストはかなり下がると思います

> **Tips**
>
> <strong>コードブロックのライト対応は正直一番効きます。</strong>記事の大半がコードのブログだと、そこだけ真っ黒なのは<strong>ページ全体が破綻して見えちゃうんですよね</strong>

> **Tips**
>
> Copy ボタンは `useEffect` での DOM 操作で作れます。サーバー側で HTML を作っていても、後から差し込めるので地味に便利です

## 参考リンク

- [Zenn](<https://zenn.dev/>)
- [Qiita](<https://qiita.com/>)
- [DEV Community](<https://dev.to/>)
- [Notionブログのレイアウト崩れ対策（別記事）](<https://kt-tech.blog/blogs/notion-blog-layout-fix>)
- [SEO完全対策 — sitemap動的生成からAI検索対応まで（別記事）](<https://kt-tech.blog/blogs/seo-sitemap-ai-search-optimization>)

## まとめ

- 3サイトを見比べて50件+の改善候補を出して、30件+を実装しました
- 一番効いたのはライト/ダーク対応だと思います
- OGP動的生成とRSSで、SNSでシェアされたときの見栄えも結構よくなりました
