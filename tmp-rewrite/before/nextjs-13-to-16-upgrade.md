# 【実践】Next.js 13→16メジャーアップグレードの全記録 — 破壊的変更と対応策

- URL: https://kt-tech.blog/blogs/nextjs-13-to-16-upgrade
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, TypeScript, React

## この記事でわかること

- Next.js 15 で params が Promise になった変更と、全動的ルートへの影響
- useSearchParams に Suspense 境界が必須になった件の対処（GA の共通コンポーネントが詰まる）
- 3世代スキップで一気に上げるときの進め方と、実測したビルド速度の変化

## 前提

Next.js App Router のプロジェクト。この記事は 13.4 → 16.1 へのアップグレード記録です

> <strong>概要</strong>: Next.js 13.4から16.1へのメジャーアップグレードでぶつかった破壊的変更と対応策をまとめました。params型のPromise化、useSearchParamsのSuspense必須化、Turbopack標準化とか、各バージョンで効いてきた変更を順番に見ていきます。

## はじめに

Next.js 13 から 16 へ、3 世代すっ飛ばしてアップグレードしました。きっかけは Cloudflare Workers への移行で、OpenNext が Next.js 15 以上を要求してきたからです。段階的にやるか一気にやるかは結構迷ったんですが、<strong>各バージョンの破壊的変更を先に洗い出してから一気に上げる</strong>ことにしました。

---

## 1. Next.js 15: params型がPromiseに変更

### 変更内容

<strong>Next.js 15</strong> で、動的ルートの `params` をはじめとするリクエスト依存の API（`params` / `searchParams` / `cookies()` / `headers()` / `draftMode()`）が Promise を返すように変わりました。プリレンダリング時とレンダリング時を分けるためみたいです。

> **ポイント**
>
> <strong>Next.js 14 までは同期的にアクセスできました。</strong>15 では一時的に同期アクセスも残されていたんですが、<strong>16 では </strong><strong>`await`</strong><strong> が必須</strong>になっています。`npx @next/codemod@latest upgrade` で自動変換できるので、とりあえずこれを流しましょう。

### Before（Next.js 14 以前）

```typescript
// src/app/blogs/[blogId]/page.tsx
export default function BlogDetail({ params }: { params: { blogId: string } }) {
  const { blogId } = params; // 同期的にアクセス可能
  // ...
}
```

### After（Next.js 15+）

```typescript
// src/app/blogs/[blogId]/page.tsx
export default async function BlogDetail({ params }: { params: Promise<{ blogId: string }> }) {
  const { blogId } = await params; // awaitが必須
  // ...
}
```

### 影響範囲

- `[blogId]/page.tsx` — ブログ詳細ページ
- `[categoryId]/page.tsx` — カテゴリ別一覧ページ
- `[tagId]/page.tsx` — タグ別一覧ページ
- `page/[pageId]/page.tsx` — ページネーション
- `generateMetadata`関数のparams引数も同じく変更（地味に忘れがち）

### 対応のポイント

```typescript
// generateMetadataも同様にawaitが必要
export async function generateMetadata({ params }: { params: Promise<{ blogId: string }> }) {
  const { blogId } = await params;
  const blog = await getDetail(blogId);
  return { title: blog.title };
}
```

## 2. Next.js 15: useSearchParamsにSuspense境界必須

### 変更内容

Next.js 15では、`useSearchParams()`を使うコンポーネントを`<Suspense>`で囲むのが必須になりました。囲まないとビルドエラーになります。

### ビルドがコケたコンポーネント

Google Analyticsのページビュー追跡で`useSearchParams`を使っていたので、ここでビルドがコケました。

### Before

```typescript
// libs/gtag.ts のPageviewコンポーネント
'use client';
import { useSearchParams } from 'next/navigation';

export function GoogleAnalytics() {
  const searchParams = useSearchParams(); // Suspenseなしで使用
  // ...
}
```

### After

```typescript
// layout.tsx
import { Suspense } from 'react';
import { GoogleAnalytics } from '@/libs/gtag';

export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        <Suspense fallback={null}>
          <GoogleAnalytics />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
```

### 検索ページでの対応

検索フォームのコンポーネントも、同じくSuspenseで囲む必要がありました。

```typescript
<Suspense fallback={<SearchFormSkeleton />}>
  <SearchForm />
</Suspense>
```

## 3. Next.js 16: Turbopack標準化

### 変更内容

Next.js 16では、Turbopackがデフォルトのバンドラーになりました。

### ビルド速度の改善

| 指標 | webpack（Next.js 13） | Turbopack（Next.js 16） |
| --- | --- | --- |
| dev起動 | 約3.5秒 | 約1.2秒 |
| HMR | 約800ms | 約200ms |
| プロダクションビルド | 約45秒 | 約30秒 |

### 注意点

- `next.config.js`のwebpack設定はTurbopackでは無視される
- カスタムwebpackプラグインを使用している場合は移行が必要
- 今回のプロジェクトはwebpackのカスタム設定がなかったので影響なしでした（助かった）

## 4. React 18→19の変更点

### 型定義の更新

React 19では型定義が結構変わっています。`@types/react@19`への更新が必要です。

```bash
npm install @types/react@19 @types/react-dom@19
```

### 主な型の変更

```typescript
// React.FC の children が暗黙的に含まれなくなった
// Before
const Component: React.FC = ({ children }) => { ... };

// After - 明示的にchildrenを定義
const Component: React.FC<{ children: React.ReactNode }> = ({ children }) => { ... };
```

### useRef の変更

```typescript
// Before: initialValueがnullでもOK
const ref = useRef<HTMLDivElement>(null);

// After: React 19では RefObject の型が変更
// null初期値の場合は MutableRefObject ではなく RefObject を返す
const ref = useRef<HTMLDivElement>(null);
// 型は RefObject<HTMLDivElement | null> になる
```

---

## Tips

> **Tips**
>
> <strong>段階的にやるより、一気に上げたほうが楽なこともあります。</strong>13→14→15→16 と刻むと、中間バージョンごとに動作確認が要るんですよね。一気に上げればその確認が1回で済みます。

> **Tips**
>
> <strong>手で直す前に、まず codemod を走らせましょう。</strong>`npx @next/codemod@latest upgrade` で、params の await 化とか破壊的変更の大半は自動で直してくれます。残りは TypeScript の型エラーで拾うのが楽なので、`strict` は入れておくといいと思います。

> **注意**
>
> <strong>詰むのは Next.js 本体より、正直周辺パッケージのほうです。</strong>着手前に `npm outdated` で全依存を見て、Next.js の新バージョンに追従していないパッケージを先に洗い出しておくと、途中で止まらずに済みます。

## まとめ

- Next.js 13→16の3世代スキップは、<strong>先に破壊的変更を洗い出しておけば普通にいける</strong>
- 最大の破壊的変更は <strong>params 型の Promise 化</strong>（<strong>Next.js 15</strong> で導入、16 で必須化）で、動的ルートは全部直すことになる
- <strong>useSearchParams の Suspense 必須化</strong>（Next.js 15）は Google Analytics とかの共通コンポーネントに効いてくるので、<strong>サイト全体のビルドが止まる</strong>
- <strong>Turbopack標準化</strong>（Next.js 16）は基本タダで恩恵を受けられる（これはかなり嬉しい）
- React 19の型変更は`@types/react@19`への更新でだいたい対応できる

## 参考リンク

- [Next.js: Upgrade Guide](<https://nextjs.org/docs/app/guides/upgrading>)
- [Next.js codemods](<https://nextjs.org/docs/app/guides/upgrading/codemods>)
- [Next.js アプリを OpenNext で Cloudflare Workers にデプロイする（別記事）](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>)
- [Google Analytics4を導入してみた（別記事・Suspense 問題の当事者）](<https://kt-tech.blog/blogs/t0xx4djphp>)
