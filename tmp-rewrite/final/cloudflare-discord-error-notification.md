# 【実装】Cloudflare Workers + Next.js でエラーをDiscord Webhookに自動通知する仕組みを作った

- URL: https://kt-tech.blog/blogs/cloudflare-discord-error-notification
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-23
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, Cloudflare, TypeScript, Discord

## この記事でわかること

- Discord Webhook だけでエラー通知を成立させる実装（外部サービス不要）
- worker.ts と API ルートで環境変数の取り方が違う問題と、共通化の切り方
- void で fire-and-forget にして、通知がレスポンスを遅くしないようにする方法
- 通知の連打を止める工夫と、メールアドレスをそのまま送らないためのマスク

## 前提

Next.js（App Router）を Cloudflare Workers（OpenNext）で運用していること。Discord サーバーと Webhook URL が作れること。

> **ポイント**
>
> Cloudflare Workers + Next.js の環境で、全APIルートのエラーをDiscord Webhookに自動で通知する仕組みを作りました。3段階の重要度分類、fire-and-forget で遅くしない工夫、PIIマスクなど、実際に運用するうえで気にしたところを書いていきます。

## はじめに

個人開発のプロダクトを Cloudflare Workers にデプロイして運用していたんですが、本番でエラーが起きても気づけないという問題がありました。`console.error` でログは出しているものの、Cloudflare のダッシュボードを自分から見に行かないと気づけないんですよね(わざわざ見に行くのは正直めんどくさい)。

なので、Discord Webhook を使ってエラーを自動で通知する仕組みを作ってみました。

---

## 1. 全体設計

### アーキテクチャ

```text
APIルート catch → notifyError() → Discord Webhook POST
worker.ts catch → notifyError(env, ...) → Discord Webhook POST
                        ↓
              buildDiscordPayload() ← 共通関数
```

環境変数の取り方が、呼び出す場所によって違います。

- Next.js APIルートでは `process.env` から取得
- worker.ts（Cloudflare Worker エントリポイント）では `env` オブジェクトから取得

この違いがあるので、`notifyError` 関数は2箇所に置きつつ、Discord embed のペイロードを組み立てる部分だけ `buildDiscordPayload()` として共通化しています。

### 3段階の重要度

| レベル | アイコン | 色 | 基準 |
| --- | --- | --- | --- |
| critical | 🚨 | 赤 | プロダクトが機能しなくなる |
| warning | ⚠️ | 黄 | 一部機能に影響するが動く |
| notice | 💬 | 紫 | 情報として把握 |

## 2. notifyError の実装

### ペイロードを組み立てる共通関数

```typescript
// src/lib/error-notify.ts
export function buildDiscordPayload(
  options: ErrorNotifyOptions,
  appEnv: string
): object {
  const config = SEVERITY_CONFIG[options.severity];
  const envEmoji = ENV_EMOJI[appEnv] ?? "⚪";
  const fields = options.metadata
    ? Object.entries(options.metadata).map(([name, value]) => ({
        name: `🔹 ${name}`,
        value: `\`${value}\``,
        inline: true,
      }))
    : [];

  return {
    embeds: [{
      author: { name: `${config.emoji} ${config.label}` },
      title: options.title,
      description: `\`\`\`\n${options.description}\n\`\`\``,
      color: config.color,
      fields,
      footer: {
        text: `${envEmoji} ${appEnv.toUpperCase()}  •  anoni`,
      },
      timestamp: new Date().toISOString(),
    }],
  };
}
```

この関数は webhook URL や環境変数の取り方に依存しないので、どこからでも使えます。

### Next.js APIルート用

```typescript
// src/lib/error-notify.ts
export async function notifyError(options: ErrorNotifyOptions): Promise<void> {
  console.error(
    `[${options.severity.toUpperCase()}] ${options.title}:`,
    options.description
  );

  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;

  const env = process.env.APP_ENV
    || (process.env.NODE_ENV === "production" ? "prod" : "local");

  await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildDiscordPayload(options, env)),
  }).catch(() => {});
}
```

`console.error` も中でやっているので、呼び出し側は `void notifyError(...)` だけで済みます。地味に楽です。

### worker.ts 用（Cloudflare Worker）

```typescript
// worker.ts
import { buildDiscordPayload, type ErrorNotifyOptions } from "./src/lib/error-notify";

async function notifyError(
  env: CloudflareEnv,
  options: ErrorNotifyOptions
): Promise<void> {
  console.error(...);
  const webhookUrl = env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;
  await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildDiscordPayload(options, env.APP_ENV || "local")),
  }).catch(() => {});
}
```

worker.ts では `process.env` が使えないので、`env` オブジェクトを引数で受け取るだけの薄いラッパーにしています。

## 3. 呼び出し側のパターン

### fire-and-forget で呼ぶ

```typescript
} catch (error) {
  void notifyError({
    severity: "critical",
    title: "Stripe Webhook 処理エラー",
    description: `イベント処理に失敗: ${error instanceof Error ? error.message : String(error)}`,
    metadata: { eventType: event.type, eventId: event.id },
  });
  return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
}
```

`void` をつけておけば Promise を await しないので、Discord への POST（100-500ms）を待たずにレスポンスを返せます。`notifyError` の中の `.catch(() => {})` で通知の失敗も握りつぶしているので、通知が原因でエラーレスポンスが遅れることもないです。

> **重要**
>
> <strong>void だけだと、通知が届かないことがあります。</strong>Cloudflare Workers では、await も `ctx.waitUntil()` もしていない処理は、レスポンスを返したあとに打ち切られることがあります（[Cloudflare 公式の説明](<https://developers.cloudflare.com/workers/runtime-apis/context/>)）。レスポンスのあとも送信を続けさせるには、APIルートでは Next.js の `after()`（15.1 以降）、worker.ts では `ctx.waitUntil()` に渡してください。どちらもレスポンスは待たせません。

```typescript
// APIルート
import { after } from "next/server";
after(() => notifyError({ ... }));

// worker.ts
ctx.waitUntil(notifyError(env, { ... }));
```

## 4. レートリミット通知の工夫

レートリミット超過は `notice` レベルなんですが、ここは2つ工夫が必要でした。

### スパム防止

同じユーザーが100回叩いたら100回通知が飛ぶのは普通に困ります(Discord が埋まる)。なので `Set` で同じキーの通知は1回だけにしています。

```typescript
const notifiedNamespaces = new Set<string>();

if (isOverLimit && !notifiedNamespaces.has(key)) {
  notifiedNamespaces.add(key);
  void notifyError({ ... });
}
```

> **注意**
>
> この `Set` はモジュールスコープなので、<strong>いつリセットされるかは制御できません</strong>。Workers の isolate は複数リクエストで使い回されるので、同じ isolate が残っている間はずっと「通知済み」扱いになります（スパムは防げますが、時間を置いて再発しても通知が飛びません）。逆に isolate が入れ替わればリセットされます。
>
> 「1 時間に 1 回だけ通知」みたいにちゃんと制御したいなら、KV など外部のストアに TTL 付きで置く必要があります。個人開発で「とりあえず連打を止めたい」だけなら、このままでも割と困らないと思います。

### PIIマスク

identifier にはメールアドレスが入ることがあるので、マスクしてからDiscordに送っています。

```typescript
function maskIdentifier(identifier: string): string {
  if (identifier.includes("@")) {
    const [local, domain] = identifier.split("@");
    return `${local[0]}***@${domain}`;
  }
  return identifier.length > 4
    ? `${identifier.slice(0, 2)}***${identifier.slice(-2)}`
    : "***";
}
```

## 5. 環境変数と CI/CD

### GitHub environment secrets で管理

dev / prod の2環境があるので、GitHub の environment secrets で分けて管理しています。

| 変数名 | dev | prod | local |
| --- | --- | --- | --- |
| DISCORD_WEBHOOK_URL | 設定済み | 設定済み | .env に設定 |
| APP_ENV | dev | prod | 未設定→local |

デプロイ時に `wrangler secret bulk` で Worker secrets に自動同期されます。

### 通知の見分け方

Discord embed の footer に環境アイコンが出るので、どの環境のエラーかが一目でわかります。

- 🔴 <strong>PROD</strong> — 本番エラー、即対応
- 🟡 <strong>DEV</strong> — 開発環境、確認用
- 🟢 <strong>LOCAL</strong> — ローカル開発、テスト用

## Tips

### Discord Webhook の料金とレート制限

Webhook は何本作っても、何回送っても無料です。ありがたい。レート制限（30リクエスト/分）はありますが、エラー通知くらいなら全然問題ないです。

### バッククォートのエスケープ

エラーメッセージにバッククォートが含まれると Discord の fenced code block が壊れるので、`replaceAll` でエスケープしています。

```typescript
description: `\`\`\`\n${options.description.replaceAll("\`", "ˋ")}\n\`\`\``,
```

### テストの書き方

`vi.spyOn(global, "fetch")` で fetch をモックして、`process.env` をいじればテストできます。

```typescript
it("DISCORD_WEBHOOK_URL 設定時に fetch を呼ぶ", async () => {
  process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/test";
  await notifyError({ severity: "warning", title: "テスト", description: "テスト" });
  expect(fetchSpy).toHaveBeenCalledOnce();
});
```

## まとめ

Discord Webhook でエラー通知する `notifyError` を、全APIルート（38ファイル、66箇所）に入れました。追加のライブラリは要らなくて、Cloudflare Workers でもそのまま動きます。
