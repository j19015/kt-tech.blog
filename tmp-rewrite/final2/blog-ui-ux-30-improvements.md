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

- 読了時間を文字数/600で計算して表示
- createdAtとupdatedAtが異なる場合だけ更新日を表示
- 前/次の記事へのナビ（allPostsからindexを計算）
- 画像をクリックで全画面に拡大するlightbox
- 記事末にプロフィールを出す著者カード
- シェアボタンにはてブ/Pocketを追加（Pocketは2025年7月8日にサービスが終了しているので、今から入れるならはてブだけでOKです）

## 4. SEO・アクセシビリティ

RSSフィード、OGP動的生成、PWA、スキップナビ、フォーカスリング、テキスト選択色あたりを追加しました。

## 5. その他

あとは検索ハイライト、NEWバッジ、見出しアンカー、外部リンクアイコン、Aboutのタイムラインとか、細かいものを色々入れています。

## Tips

> **Tips**
>
> DB 不要の機能だけでも、割とちゃんとしたブログになります。いいねやコメントみたいな、保存が必要な機能を後回しにするだけで、実装コストはかなり下がると思います

> **Tips**
>
> コードブロックのライト対応は、正直一番効果があります。記事の大半がコードのブログだと、そこだけ真っ黒なせいでページ全体が崩れて見えちゃうんですよね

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
- 一番効果があったのはライト/ダーク対応だと思います
- OGP動的生成とRSSで、SNSでシェアされたときの見栄えも結構よくなりました
