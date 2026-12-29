# 【実装】Next.js Server Actionsの実践パターン集

- URL: https://kt-tech.blog/blogs/nextjs-server-actions-patterns
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, TypeScript

## この記事でわかること

- Server Actions と Route Handlers の違いを、型安全性・到達性・キャッシュの観点で比較
- Server Actions が POST エンドポイントとして公開されることと、それが意味する実装上の必須事項
- userId を引数で受け取ってはいけない理由
- クライアントからの Server Actions が直列になるため、取得系に向かないという話

## 前提

Next.js App Router を使ったことがあり、TypeScript を書けること。例は Prisma と NextAuth を使っています。

> **メモ**
>
> Next.js App RouterのServer Actionsを、実際にチャットアプリで使ったときのパターンをまとめました。Route Handlersとの使い分けについても書いてます。

## はじめに

Server Actions（"use server"）は、Next.js App Routerでクライアントからサーバー側の関数を直接呼べる仕組みです。Route Handlersと比べると、API設計もfetchラッパーも要らなくて、そのまま型安全に呼べるのがいいところです。

## Server Actions vs Route Handlers

| 観点 | Server Actions | Route Handlers |
| --- | --- | --- |
| 型安全 | ✅ 自動（関数の引数/戻り値がそのまま） | ❌ 手動でrequest/response型定義 |
| エンドポイント設計 | 不要 | 必要（/api/xxx） |
| 外部からのアクセス | ⚠️ 到達できる（POSTエンドポイントとして公開される） | ✅ Webhook等で使える |
| Edge Runtime | △ 制限あり | ✅ 対応 |
| キャッシュ | なし | Cache-Control設定可 |

> **重要**
>
> <strong>Server Actions は「外から呼べない」わけではないです。</strong> export された Server Action にはビルド時に action ID が振られて、<strong>直接 POST で叩けるエンドポイントとして公開されます</strong>。UI から呼んでいなくても外から届いてしまうので、<strong>関数の中で毎回、認証と認可をチェックしないといけません</strong>。Next.js 公式にも「Always verify authentication and authorization inside each Server Action」とはっきり書かれています。

> **Tips**
>
> 使い分けの目安は「内部のCRUD操作ならServer Actions、外部連携（Webhook受信とか）ならRoute Handlers」くらいの感じです。ただこれは<strong>設計の都合であって、セキュリティの境界ではない</strong>ので注意です。

## パターン1: CRUD操作

```typescript
// services/character.ts
"use server";

import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";

export async function getCharacters() {
  // 外部から直接 POST される前提で、必ず関数内で認証・認可を確認する。
  // userId を引数で受け取ると「他人の userId を渡す」だけで
  // 他人のデータを引けてしまうため、セッションから取り出す。
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");

  return prisma.character.findMany({
    where: {
      OR: [{ userId: null }, { userId: session.user.id }],
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function getCharacterBySlug(slug: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  return prisma.character.findUnique({ where: { slug } });
}
```

シンプルなDB操作をそのまま関数として公開できるんですが、<strong>「自分のアプリからしか呼ばれない関数」ではない</strong>んですよね。なのでユーザーを特定する値は、引数ではなくセッションから取ります。そのうえで、クライアントからimportして呼ぶだけで型が通るのは、Route Handlersにはないうれしいところです。

## パターン2: getOrCreate（べき等操作）

```typescript
// services/chatHistory.ts
"use server";

export async function getOrCreateTodaySession(characterId: string) {
  // ここも同じ。userId は引数ではなくセッションから取る。
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  const userId = session.user.id;

  const date = todayDate();
  const existing = await prisma.chatSession.findUnique({
    where: { userId_characterId_date: { userId, characterId, date } },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (existing) return existing;

  return prisma.chatSession.create({
    data: { userId, characterId, date },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
}
```

## パターン3: TanStack Queryとの組み合わせ（取得系には向いてない）

Server Actionsはただの非同期関数なので、TanStack QueryのqueryFnにそのまま渡すこと自体は<strong>できます</strong>。

```typescript
// 動くが、データ取得用途には推奨しない
const { data: characters } = useQuery({
  queryKey: ["characters"],
  queryFn: () => getCharacters(),  // Server Actionを直接渡す
});
```

ただ、<strong>クライアントからの Server Actions は 1 件ずつ直列にディスパッチされます</strong>。Next.js 公式の言葉だと「Next.js dispatches Server Actions one at a time per client」で、`Promise.all` で並列にすることもできないと書かれています。なので `useQuery` をいくつ並べても並列にはならなくて、後ろのものは前のが終わるのを待つことになります（これは割と落とし穴だと思います）。

取得系は、下記のどれかに寄せるのがいいと思います。

- Server Component で `await` して取得する（並列に走る）
- クライアントから並列に取りたいなら Route Handler を用意して `fetch` する
- 1 つの Server Action の中でまとめて並列に取得する

TanStack Query と組み合わせるなら、<strong>Server Actions は </strong><strong>`useMutation`</strong><strong>（更新系）側で使う</strong>のが素直かなと思います。

```typescript
// 更新系ならServer Actionsが素直に嵌まる
const { mutate } = useMutation({
  mutationFn: (content: string) => saveMessage(sessionId, "user", content),
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["messages"] }),
});
```

## パターン4: 引数の型 + 実行時バリデーション

```typescript
// services/chatHistory.ts
"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";

const saveMessageSchema = z.object({
  sessionId: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(10000),
});

export async function saveMessage(
  sessionId: string,
  role: "user" | "assistant",  // 呼び出し側の DX のための型
  content: string,
) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");

  // 型はコンパイル時にしか効かない。実際に届く値は必ず検証する。
  const parsed = saveMessageSchema.safeParse({ sessionId, role, content });
  if (!parsed.success) throw new Error("Invalid input");

  // sessionId が本当にこのユーザーのものかも確認する
  const chatSession = await prisma.chatSession.findFirst({
    where: { id: parsed.data.sessionId, userId: session.user.id },
  });
  if (!chatSession) throw new Error("Forbidden");

  return prisma.chatMessage.create({ data: parsed.data });
}
```

> **重要**
>
> <strong>TypeScript のユニオン型は、実行時バリデーションの代わりにはならないです。</strong> 型はコンパイル時に消えるので、action ID で直接 POST されたら `role` には何の文字列でも入ってしまいます。Next.js 公式も「You should always validate input from client, as they can be easily modified」と書いています。Route Handlers で Zod が要るのと<strong>同じ理由で、Server Actions でも Zod は要ります</strong>。型で防げるのは「呼び出し側の書き間違い」だけで、「外からの変な入力」までは防げません。

## まとめ

- Server Actions は POST エンドポイントとして公開される。なので<strong>関数の中での認証・認可チェックは必須</strong>
- 引数の型は実行時には効かない。<strong>Zod とかでの実行時バリデーションも必須</strong>
- ユーザーを特定する値（userId など）は引数ではなくセッションから取る
- クライアントからの Server Actions は 1 件ずつ直列。並列で取りたいなら Server Component か Route Handler で
- 使い分けの目安は「内部の更新系 → Server Actions、外部連携・並列取得 → Route Handlers」

## 参考リンク

- [Next.js: Server Actions and Mutations](<https://nextjs.org/docs/app/getting-started/updating-data>)
- [Next.js: Security thinking in Server Components](<https://nextjs.org/blog/security-nextjs-server-components-actions>)
- [Zod](<https://zod.dev/>)
- [TanStack QueryでuseEffect/useStateパターンを撲滅する（別記事）](<https://kt-tech.blog/blogs/tanstack-query-replace-useeffect>)
