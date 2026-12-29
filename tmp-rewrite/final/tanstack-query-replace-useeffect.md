# 【実装】TanStack QueryでuseEffect/useStateパターンを撲滅する

- URL: https://kt-tech.blog/blogs/tanstack-query-replace-useeffect
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: React, TypeScript

## この記事でわかること

- useEffect + useState のデータフェッチを useQuery に置き換える具体手順（Before / After のコード付き）
- enabled で条件付きフェッチを制御する書き方
- staleTime を Infinity にする場合と、時間で切る場合の使い分け
- useEffect を完全に 0 にできないケースと、それでも減らせるもの

## 前提

React の hooks を書いたことがあり、useEffect でデータを取った経験があれば十分です。TanStack Query は初めてでも読めます。

> **メモ**
>
> データフェッチでついつい書いてしまう useEffect + useState パターンを TanStack Query に置き換えて、コードをスッキリさせつつ、キャッシュ・ローディング・エラーの管理も任せてしまう方法をまとめました。

## はじめに

Reactでデータフェッチといえば useEffect + useState + isLoading + error... みたいなボイラープレートが定番だと思うんですが、キャンセル・キャッシュ・再検証を全部自前で管理するとバグが混ざりがちです。そこで TanStack Query（旧React Query）を入れて、これらを任せるように書き換えました。

## Before: useEffect + useState

```typescript
// 典型的なuseEffect/useStateパターン（問題だらけ）
function useChat() {
  const [messages, setMessages] = useState([]);
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;  // 手動キャンセルフラグ

    async function loadSession() {
      setIsSessionLoading(true);
      try {
        const character = await getCharacterBySlug(slug);
        if (!character || cancelled) return;
        const session = await getOrCreateTodaySession(character.id);
        if (cancelled) return;
        setMessages(session.messages);
      } catch (error) {
        console.error(error);  // エラーハンドリング手動
      } finally {
        if (!cancelled) setIsSessionLoading(false);
      }
    }

    loadSession();
    return () => { cancelled = true; };  // クリーンアップ手動
  }, [userId, slug]);
}
```

> **重要**
>
> `cancelled` フラグ、`isLoading` の管理、エラーハンドリングを全部手動で書いていて、キャッシュもありません。依存配列のミスでもバグになります。どれも書かないとバグになるコードなのに、レビューでも割と見落とされがちです。

## After: useQuery

```typescript
// queryFnにロジックを切り出し
// userIdはServer Action側でセッションから取るので、引数では渡さない
async function fetchTodaySession(slug: string) {
  const character =
    (await getCharacterBySlug(slug)) ??
    (await getCharacterBySlug(DEFAULT_CHARACTER_SLUG));
  if (!character) return null;

  const session = await getOrCreateTodaySession(character.id);
  return {
    id: session.id,
    lastResponseId: session.lastResponseId,
    messages: session.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: new Date(m.createdAt),
    })),
  };
}

function useChat() {
  const { data: chatSession, isLoading: isSessionLoading } = useQuery({
    queryKey: ["chatSession", userId, selectedSlug],
    queryFn: () => fetchTodaySession(selectedSlug),
    enabled: !!userId,       // userIdがないときはフェッチしない
    staleTime: Infinity,     // 手動でinvalidateするまでキャッシュ有効
  });

  // queryのdataが変わったらローカルstateに同期
  useEffect(() => {
    if (!chatSession) return;
    sessionIdRef.current = chatSession.id;
    setMessages(chatSession.messages);
  }, [chatSession]);
}
```

## enabled オプションでの条件付きフェッチ

useSessionが非同期で、userIdがundefinedの間はフェッチを止めたい、みたいな場合は enabled: !!userId と書くだけで制御できます。useEffectの if (!userId) return; も要らなくなります。これは地味に嬉しい。

```typescript
// キャラ一覧取得もenabledで制御
const { data: characters = FALLBACK } = useQuery({
  queryKey: ["characters", session?.user?.id],
  queryFn: () => getCharacters(),
  staleTime: 5 * 60 * 1000,  // 5分キャッシュ
  enabled: !!session?.user?.id,
});
```

## useEffectを完全に0にできないケース

チャットみたいにリアルタイムでメッセージを追記していくケースだと、queryのdataをそのまま使うことはできません（送信するたびにローカルでメッセージを追加するので）。queryのdataからローカルstateに初期値を同期するuseEffectは残ってしまうんですが、それでも手動のloading管理やキャンセルフラグは要らなくなります。

> **Tips**
>
> `queryClient.setQueryData` でローカルを更新する方法もあるんですが、チャットみたいに頻繁に追記する場合はローカル state のほうがシンプルだと思います。

## 参考リンク

- [TanStack Query 公式ドキュメント](<https://tanstack.com/query/latest/docs/framework/react/overview>)
- [You Might Not Need an Effect（React 公式）](<https://react.dev/learn/you-might-not-need-an-effect>)
- [コードレビューで見つけたセキュリティ・並行処理の落とし穴（別記事）](<https://kt-tech.blog/blogs/code-review-security-concurrency>)
- [React Context → zustand 移行ガイド（別記事）](<https://kt-tech.blog/blogs/react-context-to-zustand>)

## まとめ

useEffect + useState のデータフェッチを useQuery に置き換えると、キャンセル・ローディング・エラーは TanStack Query がよしなにやってくれるので、コードがかなりスッキリします。Server Actionsも queryFn で直接呼べますが、クライアントからの Server Actions は1件ずつ順番に実行されます。useQuery を並べても並列にはならないので、並列で取りたいデータは Route Handler か Server Component で取る方がいいです（[Next.js Server Actionsの実践パターン集](<https://kt-tech.blog/blogs/nextjs-server-actions-patterns>)に書いています）。
