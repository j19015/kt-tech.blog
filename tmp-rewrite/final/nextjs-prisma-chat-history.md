# 【実装】Next.js + Prismaでチャット履歴を永続化する設計と実装

- URL: https://kt-tech.blog/blogs/nextjs-prisma-chat-history
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, TypeScript

## この記事でわかること

- ユーザー × キャラ × 日付の複合ユニーク制約でセッションを一意にする DB 設計
- 「あれば取得、なければ作成」の getOrCreate パターンの実装
- OpenAI の previous_response_id をセッションに持たせて、日単位で文脈を切る方法
- 日付をキーにするときに踏むタイムゾーンの問題

## 前提

Next.js App Router と Prisma の基本がわかること。リレーションとマイグレーションを書いたことがあれば十分です。

> **メモ**
>
> AIキャラクターチャットアプリで、チャット履歴をDBに残して、リロードしても会話が戻ってくるようにしたときの記録です。

## はじめに

AIキャラクターとチャットできるWebアプリを作っていたんですが、ページをリロードすると会話が全部消えてしまう問題がありました...。ユーザーからすると、リロードしても今日の会話は残っていてほしいですよね。あと、キャラクターごと・日付ごとにセッションを分けて管理したい、という要件もありました。

## DBスキーマ設計

モデルは3つ足しました。ChatSessionには複合ユニーク制約（userId × characterId × date）を付けて、同じユーザー・同じキャラ・同じ日には1セッションしかできないようにしています。

### Characterモデル

```text
model Character {
  id         String   @id @default(cuid())
  slug       String   @unique  // URL に使う識別子
  name       String             // 表示名
  imagePath  String             // アバター画像パス
  promptFile String             // プロンプトファイル名
  userId     String?            // null=全員利用可, 有=個人専用
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  user         User?         @relation(...)
  chatSessions ChatSession[]
}
```

> **Tips**
>
> `userId` を nullable にしておくと、「デフォルトキャラ（全員使える）」と「個人専用キャラ」を同じテーブルで管理できます。地味に便利です。

### ChatSession / ChatMessageモデル

```text
model ChatSession {
  id             String   @id @default(cuid())
  userId         String
  characterId    String
  date           DateTime @db.Date  // 日付のみ（時刻なし）
  lastResponseId String?            // OpenAI文脈維持用
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  user      User          @relation(...)
  character Character     @relation(...)
  messages  ChatMessage[]

  @@unique([userId, characterId, date])  // 核心の複合ユニーク制約
}

model ChatMessage {
  id        String   @id @default(cuid())
  sessionId String
  role      String   // "user" | "assistant"
  content   String
  createdAt DateTime @default(now())

  session ChatSession @relation(...)

  @@index([sessionId, createdAt])  // 時系列取得の高速化
}
```

## セッション管理のServer Action

「今日のセッションがあれば取ってくる、なければ作る」というgetOrCreateパターンを使っています。

```typescript
"use server";

function todayDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export async function getOrCreateTodaySession(characterId: string) {
  // userId は引数で受け取らず、セッションから取る。
  // Server Action は外部から直接 POST できるので、
  // 引数で受けると「他人の userId を渡す」だけで他人の履歴を引けてしまう。
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  const userId = session.user.id;

  const date = todayDate();

  const existing = await prisma.chatSession.findUnique({
    where: {
      userId_characterId_date: { userId, characterId, date },
    },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  if (existing) return existing;

  return prisma.chatSession.create({
    data: { userId, characterId, date },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
}
```

> **注意**
>
> <strong>`todayDate()`</strong><strong> は実行環境のタイムゾーンに依存します。</strong>サーバーが UTC だと、日付が変わるのは日本時間の朝 9 時です。0 時〜9 時の会話は前日のセッションに入って、朝 9 時をまたぐと会話の途中でセッションが切り替わってしまいます（これはかなり気づきにくい）。「ユーザーにとっての 1 日」を基準にしたいなら、タイムゾーンを明示して日付を出しておきましょう（`Intl.DateTimeFormat` で `timeZone: "Asia/Tokyo"` を指定するなど）。
>
> 逆にサーバーが日本時間だと、`new Date(年, 月, 日)` は UTC では前日の 15 時になります。Prisma は渡した `Date` を `toISOString()` で UTC にして保存するので、`@db.Date` の列には前日の日付が入ります。日本時間で出した `YYYY-MM-DD` の文字列を `new Date()` に渡せば UTC の 0 時になって、日付はずれません。

## OpenAI文脈の管理

OpenAI Responses APIのprevious_response_idを使うと、過去の会話を毎回送り直さなくても文脈を保てます。このIDはChatSessionのlastResponseIdに入れておきます。日をまたぐと新しいセッションが作られてlastResponseIdがnullに戻るので、1日ごとに文脈がリセットされます。

```typescript
// メッセージ送信後にresponseIdを保存
await updateLastResponseId(sessionId, responseId);

// 次のリクエストでprevious_response_idとして渡す
const response = await client.responses.create({
  model: "gpt-4.1-mini",
  input: userInput,
  previous_response_id: session.lastResponseId,
  instructions: systemPrompt,
});
```

## まとめ

複合ユニーク制約（userId × characterId × date）でセッションを1つに絞り、AIの文脈もlastResponseIdで日付ごとにリセットするようにしました。日付をキーにする設計なら、<strong>タイムゾーンをどこに合わせるかは最初に決めておいた方がいい</strong>です。

## 参考リンク

- [Prisma: 複合ユニーク制約](<https://www.prisma.io/docs/orm/prisma-schema/data-model/models#defining-a-unique-field>)
- [OpenAI: Responses API（会話の継続）](<https://platform.openai.com/docs/guides/conversation-state>)
- [Next.js Server Actionsの実践パターン集（別記事）](<https://kt-tech.blog/blogs/nextjs-server-actions-patterns>)
- [コードレビューで見つけたセキュリティ・並行処理の落とし穴（別記事）](<https://kt-tech.blog/blogs/code-review-security-concurrency>)
