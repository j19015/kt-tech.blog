# 【トラブルシューティング】本番デプロイで遭遇した問題と解決策まとめ

- URL: https://kt-tech.blog/blogs/production-deploy-troubleshooting
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-15
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Cloudflare, Next.js

## この記事でわかること

- 新規 DB で pgvector 拡張が入っておらず prisma db push が落ちる件
- NextAuth v5 を Workers で動かすと UntrustedHost になる理由と trustHost: true
- 環境変数が未設定だとビルドが止まる実装への対処
- robots.txt / noindex を環境変数で切り替える実装
- メール認証をバイパスして E2E テストを回す方法

## 前提

Cloudflare Workers に Next.js をデプロイする構成。Prisma / NextAuth v5 / Stripe を使っている前提の事例集です。

> <strong>概要</strong>: Next.js × Cloudflare Workers の本番環境を初めてデプロイしたときにぶつかった問題と、その解決策をまとめました。pgvector拡張の入れ忘れ、NextAuth v5のUntrustedHostエラー、robots.txtの環境ごとの出し分けとか、実際に踏んだものの寄せ集めです。

## はじめに

本番環境を一から作ってデプロイしてみたら、開発環境では起きなかった問題が結構出てきました...。この記事では、それぞれの原因と解決策を残しておきます。

---

## 1. pgvector拡張の未インストール

### 症状

GitHub Actionsのデプロイで `prisma db push` が落ちました。

```text
Error: ERROR: type "vector" does not exist
```

### 原因

新しく作ったPrisma PostgresのDBに、pgvector拡張が入っていなかったのが原因でした。開発環境ではDockerの初期化スクリプトで勝手に入っていたので、全然気づかなかったです。

### 解決策

`DIRECT_URL` を使って、ローカルからpgvector拡張を入れました。

```bash
psql '[DIRECT_URL]' -c 'CREATE EXTENSION IF NOT EXISTS vector;'
```

### 教訓

新しくDBを作ったら、マイグレーションの前にpgvectorとかの拡張を入れる手順をチェックリストに入れておくといいと思います。

---

## 2. prisma db push の --accept-data-loss

### 症状

pgvectorを直したあとも `prisma db push` がまだ落ちました(まだ落ちるのか...)。

```text
Error: Use the --accept-data-loss flag to ignore the data loss warnings
```

### 原因

新しい空のDBにスキーマをpushするとき、unique制約の追加とかが「データが消えるかもしれない変更」として引っかかるみたいです。

### 解決策

<strong>初回だけローカルから手で実行</strong>して、CIのコマンドはそのままにしています。

```bash
DIRECT_URL='[接続文字列]' bunx prisma db push --accept-data-loss
```

### 注意

`--accept-data-loss` をCIに入れっぱなしにするのは危ないです。運用中にスキーマを変えたとき、データが消えるかもしれないので。初回セットアップのときだけ手で実行するのが安全だと思います。

---

## 3. Stripe環境変数未設定によるビルドエラー

### 症状

OpenNextのビルドが落ちました。

```text
Error: STRIPE_SECRET_KEY environment variable is not set
```

### 原因

Stripeの初期化コードが、環境変数が無いと起動時にthrowするようになっていました。Stripeの本番設定が終わってない状態でデプロイしたので、そりゃ落ちますよね。

### 解決策

一旦ダミー値をGitHub Secretsに入れて、ビルドを通しました。

```bash
gh secret set STRIPE_SECRET_KEY --env prod --body 'sk_test_dummy'
gh secret set STRIPE_PUBLISHABLE_KEY --env prod --body 'pk_test_dummy'
gh secret set STRIPE_WEBHOOK_SECRET --env prod --body 'whsec_dummy'
gh secret set STRIPE_PRICE_ID --env prod --body 'price_dummy'
```

> **注意**
>
> ダミー値のままだと決済は動かないので、Stripe のビジネスオンボーディングが終わったら本番キーに差し替えましょう。<strong>本物のキーを入れるときは </strong><strong>`--body`</strong><strong> じゃなくて標準入力から渡してください</strong>（引数だとシェル履歴に残ります）。

### 教訓

環境変数が無くてもアプリが落ちないように、Stripeの初期化にガードを入れておくのもアリだと思います。

---

## 4. NextAuth v5 の UntrustedHost エラー

### 症状

`/api/auth/session` が500エラーを返してきました。

### 原因の特定

`wrangler tail` でWorkerのログを見てみます。

```bash
npx wrangler tail [worker-name] --format json
```

ログには下記のエラーが出ていました。

```text
[auth][error] UntrustedHost: Host must be trusted. URL was: https://example.com/api/auth/session
```

### 原因

NextAuth v5は、Cloudflare Workersだとリクエストヘッダの `host` の扱いが普通のNode.jsサーバーと違うみたいです。`NEXTAUTH_URL` を設定していても、`trustHost` を明示的に付ける必要がありました。

### 解決策

NextAuthの設定に `trustHost: true` を足すだけです。

```typescript
export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,  // ← これを追加
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  // ...
});
```

### 教訓

Cloudflare Workers上でNextAuth v5を使うなら、`trustHost: true` はもう必須だと思っておいた方がいいです。

---

## 5. カスタムドメインのAPI設定

### 方法

Cloudflare Dashboardに行かなくても、APIで設定できます。地味に便利です。

```bash
curl -X PUT \
  "https://api.cloudflare.com/client/v4/accounts/[ACCOUNT_ID]/workers/domains" \
  -H "Authorization: Bearer [API_TOKEN]" \
  -H "Content-Type: application/json" \
  -d '{"hostname":"example.com","service":"worker-name","environment":"production"}'
```

- SSL証明書は自動発行
- DNSがCloudflareで管理されていれば即時反映

---

## 6. robots/noindex の環境変数切り替え

### 課題

- prod: いずれはSEO的にも公開したいけど、今はまだ非公開にしておきたい
- dev: 常に非公開
- 同じコードのまま環境ごとに切り替えたい

### 解決策

環境変数 `ROBOTS_ALLOW` で切り替えるようにしました。

<strong>robots.ts:</strong>

```typescript
export default function robots(): MetadataRoute.Robots {
  const isPublic = process.env.ROBOTS_ALLOW === "true";

  if (!isPublic) {
    return {
      rules: [{ userAgent: "*", disallow: ["/"] }],
    };
  }

  return {
    rules: [{
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/admin/", "/mypage/", "/chat/", ...],
    }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
```

<strong>layout.tsx:</strong>

```typescript
robots: {
  index: process.env.ROBOTS_ALLOW === "true",
  follow: process.env.ROBOTS_ALLOW === "true",
  // ...
},
```

<strong>運用:</strong>

- 非公開（デフォルト）: `ROBOTS_ALLOW` を設定しない
- 公開時: `gh secret set ROBOTS_ALLOW --env prod --body "true"` → 再デプロイ

---

## 7. DBからトークン取得でE2Eテスト

### 課題

メール認証でログインするアプリなので、PlaywrightでE2Eテストを回そうとするとログインできません。

### 解決策

DBに直接ログイントークンを作って、Playwrightでそのトークンを使ってログインさせます(ちょっとズルい)。

```sql
-- 有効期限10分のログイントークンを直接作成
INSERT INTO "VerificationToken" (identifier, token, expires)
VALUES ('login:user@example.com', 'e2e-test-token', NOW() + INTERVAL '10 minutes');
```

```typescript
// Playwrightでトークンを使ってログイン
await page.goto('https://example.com/api/auth/verify-login?token=e2e-test-token');
await page.waitForURL('**/chat**');
```

### メリット

- メール送信を待つ必要がない
- CI/CDでも自動テスト可能
- トークンの有効期限を自由に設定できる

---

## Tips

> **Tips**
>
> `wrangler tail --format json` で Worker のログをリアルタイムで見られます。本番のデバッグにかなり便利です

> **Tips**
>
> Terraform の `-target` オプションを使うと、依存関係のないリソースだけ先に apply できます。例: `terraform apply -target=module.r2`

> **Tips**
>
> GitHub Secrets の値は CLI からも見られません。なのでパスワードマネージャーとかに別で保存しておきましょう

> **Tips**
>
> Stripe の本番申請の前に、特定商取引法に基づく表示ページが必要です。利用規約とプライバシーポリシーだけだと足りないので注意

## 参考リンク

- [Auth.js: trustHost](<https://authjs.dev/reference/core#trusthost>)
- [Cloudflare: wrangler tail](<https://developers.cloudflare.com/workers/observability/logs/real-time-logs/>)
- [Next.js × Cloudflare Workers の本番環境を一から構築する（別記事）](<https://kt-tech.blog/blogs/nextjs-cloudflare-workers-setup>)
- [GitHub Actions で Cloudflare Workers への CI/CD パイプラインを構築する（別記事）](<https://kt-tech.blog/blogs/github-actions-cloudflare-cicd>)

---

## まとめ

- <strong>pgvector</strong>: 新規DB作成後に `CREATE EXTENSION IF NOT EXISTS vector;` を忘れずに
- <strong>prisma db push</strong>: 初回は `--accept-data-loss` が必要だが、CIには入れない
- <strong>NextAuth v5 + Workers</strong>: `trustHost: true` は必須
- <strong>Stripe未設定</strong>: 一旦ダミー値でビルドを通して、あとから差し替え
- <strong>robots.txt</strong>: 環境変数で公開/非公開を切り替え。コードを変えなくていいのが楽
- <strong>E2Eテスト</strong>: DBを直接触ればメール認証を飛ばせる
