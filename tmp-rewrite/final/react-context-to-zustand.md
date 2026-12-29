# 【実装】React Context → zustand移行ガイド（persist + レガシー値マイグレーション）

- URL: https://kt-tech.blog/blogs/react-context-to-zustand
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: React, TypeScript

## この記事でわかること

- React Context を zustand に置き換えて Provider の入れ子を消す手順
- persist ミドルウェアで localStorage に残す設定
- localStorage に古い形式の値が残っているユーザーを壊さない merge 関数の書き方
- Next.js で persist を使うときの hydration 問題とその対処

## 前提

React Context で状態管理をしたことがあること。zustand は初めてでも読めます。例は Next.js App Router です。

> **メモ**
>
> React Contextを、zustandのpersistミドルウェアでlocalStorageに残す形に移したときの手順と、古い値のマイグレーションのやり方をまとめました。

## はじめに

React Contextで管理していたキャラクター選択と言語設定を、zustandに移しました。Contextのつらいところ（Provider地獄とか、要らない再レンダリングとか）をなくしつつ、ついでにlocalStorageへの永続化も足しています。

## Before: React Context

```typescript
const CharacterContext = createContext<CharacterContextType>(...);

export function CharacterProvider({ children }) {
  const [selected, setSelected] = useState(DEFAULT_SLUG);
  // localStorage読み込み、レガシー値変換...
  return (
    <CharacterContext.Provider value={{...}}>
      {children}
    </CharacterContext.Provider>
  );
}

// layout.tsx — Provider地獄
<AuthSessionProvider>
  <LanguageProvider>
    <CharacterProvider>
      {children}
    </CharacterProvider>
  </LanguageProvider>
</AuthSessionProvider>
```

## After: zustand + persist

```typescript
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface CharacterStore {
  selectedSlug: string;
  setSelectedSlug: (slug: string) => void;
}

// 旧形式（色名）→ 新形式（slug）の対応表
const DEFAULT_SLUG = "char-a";
const LEGACY_SLUG_MAP: Record<string, string> = {
  blue: "char-b",
  red: "char-a",
};

export const useCharacterStore = create<CharacterStore>()(
  persist(
    (set) => ({
      selectedSlug: DEFAULT_SLUG,
      setSelectedSlug: (slug) => set({ selectedSlug: slug }),
    }),
    {
      name: "selectedCharacter", // localStorageキー
      merge: (persisted, current) => {
        const p = persisted as Partial<CharacterStore> | undefined;
        const raw = p?.selectedSlug ?? current.selectedSlug;
        return { ...current, selectedSlug: LEGACY_SLUG_MAP[raw] ?? raw };
      },
    },
  ),
);
```

## レガシー値マイグレーションのポイント

> **注意**
>
> 既存ユーザーの localStorage に古い形式の値（`"blue"`, `"red"`）が残っている場合は、`merge` 関数でマイグレーションします。Map で変換すれば `let` も要らないので、割とスッキリ書けます。

> **Tips**
>
> 変換ルールが増えてきたり、保存形式自体を変えるときは、`version` と `migrate` オプションを使った方が見通しがいいと思います。`merge` は毎回走るのに対して、`migrate` は保存されている version が古いときだけ走ります。

persist の merge オプションは、localStorageから読み込んだ値とデフォルト値をマージする関数です。ここで古い値を変換しておけば、既存ユーザーのデータを壊さずに移行できます。ありがたい。

## layout.tsxの変更

```typescript
// Before: Provider地獄
<AuthSessionProvider>
  <LanguageProvider>
    <CharacterProvider>{children}</CharacterProvider>
  </LanguageProvider>
</AuthSessionProvider>

// After: Providerが不要に
<AuthSessionProvider>
  {children}
</AuthSessionProvider>
```

## 移行チェックリスト

1. zustand storeファイルを作成（persist設定、レガシーマイグレーション含む）
1. 各コンポーネントのimportをuseContext → useXxxStore に置換
1. layout.tsxからProvider wrapperを削除
1. 旧Contextファイルを削除
1. ビルド・動作確認（localStorage既存値の互換性確認含む）

## まとめ

zustandはProviderが要らなくてimportして使うだけなので、Provider地獄から抜けられます。storeにはUIに必要な最小限のstate（slugとか）だけ持たせて、派生データはhookで計算します。

> **重要**
>
> <strong>Next.js で persist を使うときは、hydration に注意してください。</strong>サーバー側には localStorage がないので初期値で HTML が作られるのに、クライアントには保存値があるからです。zustand v5 のソースを見ると、hydration 中は保存値を混ぜる前の初期値（`getInitialState()`）を使うようになっているので、エラーは出にくくなっています。ただ、保存値が初期値と違うと、初期値が一瞬見えてから保存値に切り替わります。公式ドキュメントには、hydration エラーが出たときの対処も載っています。対処は 2 つあって、マウント後にだけ値を使うか、`skipHydration: true` にして `useEffect` で `rehydrate()` を呼ぶかのどっちかです。

## 参考リンク

- [Zustand: persist ミドルウェア](<https://zustand.docs.pmnd.rs/integrations/persisting-store-data>)
- [Zustandを用いた状態管理について（別記事）](<https://kt-tech.blog/blogs/9nped3b921>)
- [TanStack QueryでuseEffect/useStateパターンを撲滅する（別記事）](<https://kt-tech.blog/blogs/tanstack-query-replace-useeffect>)
