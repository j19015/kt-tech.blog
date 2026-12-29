# 【設定・環境構築】Neon → Prisma Postgres 移行とローカル開発環境の構築

- URL: https://kt-tech.blog/blogs/neon-to-prisma-postgres-migration
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-26
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Cloudflare

## この記事でわかること

- Neon から Prisma Postgres に移して、Workers から HTTP でつなぐ構成
- accelerateUrl だけで接続でき、$extends(withAccelerate()) は不要だということ
- マイグレーション用に DIRECT_URL が別途必要な理由
- HTTP 接続プール経由だと interactive transaction が不安定になる件

## 前提

Prisma v7 以上、Prisma Postgres のアカウント、ローカルに PostgreSQL が稼働していること。

> **メモ**
>
> Neon から Prisma Postgres に DB を移したときの話と、ローカルの PostgreSQL と両立させる設定をまとめました。`accelerateUrl` コンストラクタオプション、`.env` の使い分け、`$extends` の罠とか、実際に引っかかったポイントを書いています。

## はじめに

Cloudflare Workers で動かしているアプリの DB を、Neon から Prisma Postgres に移しました。Workers からは、Prisma Accelerate 経由の HTTP でつないでいます。

> **注意**
>
> <strong>訂正（2026年12月）</strong>: 最初に公開したときは「Workers では TCP ソケットが使えないので、Neon には直接つなげない」と書いていましたが、これは誤りでした。Workers は `connect()` で外向きの TCP 接続を張れます。Neon にも HTTP / WebSocket でつなぐ `@neondatabase/serverless` があり、Prisma からは `@prisma/adapter-neon` で使えます。なので、Neon のままでも Workers からつながります。

---

## 1. Neon から移行した理由

|  | Neon | Prisma Postgres |
| --- | --- | --- |
| 接続方式 | TCP / HTTP / WebSocket | TCP / HTTP |
| Workers対応 | ○ | ○ |
| コネクションプール | Neon独自 | Prismaビルトイン |

Workers から使えるかどうかでは差がつきません。Prisma Postgres の方は、3章のとおり `accelerateUrl` を渡すだけで HTTP でつながります。

## 2. Prisma Postgres のセットアップ

Prisma Console でプロジェクトを作ると、下記の 2 つの URL が発行されます。

```bash
# 接続用（HTTP 経由）
DATABASE_URL="prisma+postgres://accelerate.prisma-data.net/?api_key=..."

# マイグレーション用（TCP 直接）
DIRECT_URL="postgres://...@db.prisma.io:5432/postgres?sslmode=require"
```

Prisma v7 では、接続先を `prisma/schema.prisma` ではなく `prisma.config.ts` に書きます。v6 まであった `directUrl` は無くなっていて、マイグレーションには `datasource.url` が使われます。なので、ここには `DIRECT_URL` を入れます。

```text
datasource db {
  provider = "postgresql"
}
```

```typescript
// prisma.config.ts
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: env("DIRECT_URL"),
  },
});
```

## 3. accelerateUrl コンストラクタオプション

Prisma v7 だと、`accelerateUrl` をコンストラクタに渡すだけで Prisma Postgres につながります。

```typescript
// Workers 環境
const prisma = new PrismaClient({
  accelerateUrl: process.env.DATABASE_URL,
});
```

> **Tips**
>
> 公式ドキュメントにある `$extends(withAccelerate())` は要らないです。`accelerateUrl` コンストラクタオプションだけで動きます。しかも `$extends` を使うと TypeScript の `include` リレーション型が壊れる罠があるので注意です(これは結構ハマりやすいと思います)。

> **注意**
>
> 2026年12月時点の Prisma の公式ドキュメントは、新しく書くコードには `accelerateUrl` ではなく `adapter` をすすめています。自前の DB につなぐ Prisma Accelerate は 2026年12月8日に終了しました。Prisma Postgres への Accelerate 接続は今のところ動きますが、こちらも終わる予定なので、これから作るなら [公式の移行ガイド](<https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7>) を先に見ておくといいと思います。

## 4. .env でローカル/リモートを切り替え

```bash
# ローカル開発用
DATABASE_URL="postgresql://postgres:postgres@localhost:5434/anoni"
DIRECT_URL="postgresql://postgres:postgres@localhost:5434/anoni"

# 本番/ステージング用（コメントアウト）
# DATABASE_URL="prisma+postgres://accelerate.prisma-data.net/?api_key=..."
# DIRECT_URL="postgres://...@db.prisma.io:5432/postgres?sslmode=require"
```

ローカルではコメントを切り替えるだけで、リモート DB にもつなげます。

> **注意**
>
> この切り替えは手軽なんですが、<strong>コメントアウトを戻し忘れたままテストデータを流し込む</strong>事故が起きやすいやり方でもあります。チームで使うとか長く運用するなら、`.env.local` / `.env.production` みたいにファイルを分ける方が安全です。あと、本番の URL には API キーが入っているので、`.env` はコミットしないでください。

## 5. &#36;transaction の制限

Prisma Postgres の HTTP 接続プール経由だと、interactive transaction が不安定になることがあるみたいです。

```typescript
// OK: 単純なトランザクション
await prisma.$transaction([
  prisma.user.update({ ... }),
  prisma.account.create({ ... }),
]);

// 注意: interactive transaction は不安定
await prisma.$transaction(async (tx) => {
  // HTTP 接続プール経由ではタイムアウトのリスクがある
});
```

## Tips

> **Tips**
>
> マイグレーションは `DIRECT_URL`（TCP）経由で走ります。`prisma migrate dev` や `prisma db push` は、ローカルでもリモートでも同じコマンドで OK です。

> **Tips**
>
> ローカル DB をリセットしたあとは、pgvector 拡張を入れ直すのを忘れがちなので注意です。`CREATE EXTENSION IF NOT EXISTS vector;` をスキーマを反映する前に流しておきましょう。

## 参考リンク

- [Prisma Postgres ドキュメント](<https://www.prisma.io/docs/postgres>)
- [Prisma: directUrl](<https://www.prisma.io/docs/orm/reference/prisma-schema-reference#directurl>)
- [Prisma v7 の engineType="client" でローカル/Workers 環境を両立させる（別記事）](<https://kt-tech.blog/blogs/prisma-v7-engine-client-workers>)
- [Bun + Prisma 7 環境構築ガイド（別記事）](<https://kt-tech.blog/blogs/bun-prisma7-setup-guide>)

## まとめ

Neon から HTTP でつなげる Prisma Postgres に移して、Workers からは `accelerateUrl` を渡すだけで接続できるようになりました。`.env` のコメント切り替えは手軽ですが、戻し忘れには注意です。interactive transaction は HTTP 経由だと不安定なので、あまり頼りすぎない方がいいです。
