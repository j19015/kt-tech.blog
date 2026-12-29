# 【トラブルシューティング】Stripe SDK を Cloudflare Workers で動かす

- URL: https://kt-tech.blog/blogs/stripe-sdk-cloudflare-workers
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-26
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Stripe, Cloudflare, TypeScript

## この記事でわかること

- Workers で Stripe SDK が接続エラーになる原因（Node の http モジュールに依存している）
- Stripe.createFetchHttpClient() を渡すだけで直るという解決策
- Webhook の署名検証で Workers だと constructEventAsync が必要な理由
- 検証にはパース前の生ボディが要るという落とし穴

## 前提

Stripe SDK v12 以上、Cloudflare Workers のデプロイ環境、Stripe アカウント。

> **メモ**
>
> Stripe SDK を Cloudflare Workers でそのまま使うと、接続エラーで落ちます。`Stripe.createFetchHttpClient()` で Fetch API ベースに切り替える解決策と、Webhook の設定までの流れをまとめました。

## はじめに

Stripe Checkout でサブスク決済を入れているアプリを Cloudflare Workers に移したら、Stripe API への接続でエラーが出るようになりました...。その原因と解決策を書いておきます。

---

## 1. エラーの内容

Workers 上で Stripe Checkout Session を作ろうとすると、下記のエラーが出ます。

```text
An error occurred with our connection to Stripe.
Request was retried 2 times.
```

### 原因

Stripe SDK は、デフォルトだと Node.js の `http`/`https` モジュールで HTTP リクエストを送っています。Cloudflare Workers ではこのモジュールが使えなかったので、接続エラーになっていました。

なお 2026年12月時点の Workers は、`nodejs_compat` を付けて `compatibility_date` を 2025-08-15 以降にすると、`http`/`https` のクライアントも使えます。Stripe SDK にも Workers 向けのビルドがあり、そちらが読み込まれれば最初から Fetch API で通信します。ただ、どちらのビルドが入るかはバンドラーの設定で変わるので、次の `createFetchHttpClient()` を書いておく方が安心だと思います。

## 2. 解決策: Fetch API ベースの HTTP クライアント

Stripe SDK に最初から入っている、Fetch API ベースのクライアントを使います。

```typescript
import Stripe from "stripe";

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error("STRIPE_SECRET_KEY is not set");
}

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  typescript: true,
  httpClient: Stripe.createFetchHttpClient(),
});
```

> **Tips**
>
> `Stripe.createFetchHttpClient()` は Stripe SDK v12+ に入っている Fetch API ベースのクライアントです。Workers の Fetch API とそのまま互換なので、この 1 行を足すだけで直ります。ありがたい。

## 3. Workers での Webhook 設定

Stripe CLI で Webhook エンドポイントを作ります。

```bash
# Webhook エンドポイント作成
stripe webhook_endpoints create \
  --url https://your-app.workers.dev/api/stripe/webhook \
  --enabled-events checkout.session.completed,customer.subscription.updated,customer.subscription.deleted
```

Webhook Secret は Workers の環境変数に入れます。

```bash
npx wrangler secret put STRIPE_WEBHOOK_SECRET
```

### 署名検証は constructEventAsync を使う

Webhook の受け口では、届いたリクエストが本当に Stripe から来たものかを署名で確かめます。Workers だと同期版の `constructEvent` が使えないので、非同期版の方を呼びます。

```typescript
const body = await request.text();  // 生の文字列で受ける
const signature = request.headers.get("stripe-signature")!;

// Workers では同期版の constructEvent は使えない。
// 内部で Node の crypto を同期呼び出ししているため。
const event = await stripe.webhooks.constructEventAsync(
  body,
  signature,
  process.env.STRIPE_WEBHOOK_SECRET!,
);
```

> **重要**
>
> <strong>署名検証を省くと、誰でも「決済が完了した」というリクエストを投げられてしまいます</strong>。Webhook の URL は外から見えるので、届いたものをそのまま信用すると誰でもタダで pro プランになれちゃいます(怖い)。あと、検証にはパース前の生のボディが要ります。`request.json()` で受けてから文字列に戻すと、バイト列が変わって検証に失敗します。

## 4. 検証したフロー

下記の流れが全部 Workers 上で動くのを確認しました。

1. `/api/stripe/checkout` → Stripe 決済ページにリダイレクト
1. テストカード（4242 4242 4242 4242）で決済完了
1. Webhook で `checkout.session.completed` イベント受信
1. DB のユーザープランが `pro` に更新
1. `/api/stripe/portal` → Customer Portal でプラン管理

## Tips

> **Tips**
>
> Stripe のエラーメッセージは「connection to Stripe」としか出ないので、原因がかなりわかりにくいです。デバッグのときはレスポンスボディに一時的にエラー詳細を入れると原因を追いやすいです。ただ、消し忘れには注意してください。本番で内部エラーをそのまま返すと、スタックトレースやキーの一部が外に出ることがあります。`wrangler tail` でログを見る方が安全だと思います。

> **Tips**
>
> Workers Secret は `wrangler secret put` コマンドで設定します。`wrangler.jsonc` には書かないでください（リポジトリに入っちゃいます）。

## 参考リンク

- [Stripe: Webhook の署名検証](<https://docs.stripe.com/webhooks#verify-official-libraries>)
- [Cloudflare Workers での Stripe 利用](<https://developers.cloudflare.com/workers/tutorials/accept-stripe-payments/>)
- [Next.js アプリを OpenNext で Cloudflare Workers にデプロイする（別記事）](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>)

## まとめ

Stripe SDK はデフォルトで Node.js の `http` を使うので、Workers では `Stripe.createFetchHttpClient()` で Fetch API ベースに切り替えます。署名検証も Workers では `constructEventAsync` の方です。エラーメッセージがふわっとしているので、デバッグのときはレスポンスに詳細を入れると追いやすいです（消し忘れ注意）。
