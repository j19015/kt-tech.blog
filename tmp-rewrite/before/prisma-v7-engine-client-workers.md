# 【トラブルシューティング】Prisma v7 の engineType="client" でローカル/Workers 環境を両立させる

- URL: https://kt-tech.blog/blogs/prisma-v7-engine-client-workers
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-26
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Cloudflare, TypeScript

## この記事でわかること

- Prisma v7 で engineType の既定が client になり、new PrismaClient() だけでは落ちるという破壊的変更
- DATABASE_URL のプロトコルで接続方法を分岐させるパターン
- ローカル用アダプタを静的 import すると Workers 向けビルドが壊れる理由と、その回避策
- seed.ts だけは同じハックが不要な理由

## 前提

Prisma v7 以上、@prisma/adapter-pg、Cloudflare Workers（OpenNext）でのデプロイ環境。

> **メモ**
>
> Prisma v7 でデフォルトになった `engineType="client"` のせいで、`new PrismaClient()` がそのままだと動かなくなりました。ローカル開発（PostgreSQL 直接接続）と本番（Cloudflare Workers + Prisma Postgres）を 1 つのコードベースで両立させる方法をまとめます。

## はじめに

Prisma v7 で <strong>エンジンタイプのデフォルトが </strong><strong>`"client"`</strong><strong> に変わりました</strong>。このエンジンタイプだと `PrismaClient` のコンストラクタに `accelerateUrl` か `adapter` のどちらかを渡さないといけなくて、今までの `new PrismaClient()` だけだとエラーになります。

で、さらに厄介なのが、ローカル開発用のアダプター（`@prisma/adapter-pg`）を普通に静的 import すると、Cloudflare Workers 向けのビルドが壊れるという問題です...

---

## 1. エラーの内容

Prisma v7 に上げると、下記のエラーが出ます。

```text
PrismaClientConstructorValidationError:
Using engine type "client" requires either "adapter" or "accelerateUrl"
to be provided to PrismaClient constructor.
```

これが芋づる式に下記の問題につながります。

- ローカル DB 接続不可（`accelerateUrl` は Prisma Postgres 用）
- `seed.ts` の失敗（独自の PrismaClient インスタンス）
- Workers ビルドエラー（`@prisma/adapter-pg` の静的 import）

## 2. ランタイム分岐パターン

`DATABASE_URL` のプロトコルを見て、初期化の方法を切り替えるようにしました。

```typescript
import { PrismaClient } from "@prisma/client";

function createPrismaClient(): PrismaClient {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  // Workers: Prisma Postgres 経由（HTTP）
  if (databaseUrl.startsWith("prisma+postgres://")) {
    return new PrismaClient({ accelerateUrl: databaseUrl });
  }

  // ローカル: @prisma/adapter-pg で TCP 直接接続
  const moduleName = "@prisma/adapter-pg";
  // eslint-disable-next-line no-eval
  const { PrismaPg } = eval(`require("${moduleName}")`);
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  return new PrismaClient({ adapter });
}
```

> **Tips**
>
> `prisma+postgres://` → Prisma Postgres（HTTP 経由）、`postgresql://` → ローカル PostgreSQL（TCP 直接接続）。URL の形式だけで切り替えるのが一番シンプルかなと思います。

## 3. なんで eval(require()) なの？

普通の `import` や `require()` だと、esbuild が静的解析してモジュールをバンドルに含めようとするんですよね。

```text
import { PrismaPg } from "@prisma/adapter-pg"
  ↓ esbuild が @prisma/adapter-pg を解析
  ↓ pg パッケージに依存
  ↓ pg が pg-cloudflare を require
  ↓ Workers 向けビルドで pg-cloudflare が解決できずエラー
```

`try-catch` で囲んだ `require()` でも esbuild はちゃんと解析しにきます（そこは見逃してくれない）。なので `eval()` で文字列として `require` を呼んで、esbuild の静的解析を丸ごと避けています。

> **Tips**
>
> Workers 環境では `DATABASE_URL` が `prisma+postgres://` なので、`eval(require())` のコードパスには来ません。なのでランタイムで問題になることはないです。

> **ポイント**
>
> <strong>正直これは最後の手です。</strong>バンドラーの設定を自分でいじれるなら、<strong>対象パッケージを </strong><strong>`external`</strong><strong> に指定する</strong>方が素直です（esbuild なら `external: ["@prisma/adapter-pg"]`）。OpenNext みたいにビルド工程が隠れていて設定を差し込みにくいときの逃げ道くらいに思っておいてください。

## 4. seed.ts への適用

`seed.ts` も自分で `PrismaClient` を作っているので、同じように分岐させます。

```typescript
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const databaseUrl = process.env.DATABASE_URL!;
const prisma = databaseUrl.startsWith("prisma+postgres://")
  ? new PrismaClient({ accelerateUrl: databaseUrl })
  : new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl }),
    });
```

> **Tips**
>
> `seed.ts` は `bun` で直接実行するので、`eval(require())` はいらないです。esbuild を通らないので、普通の `import` で大丈夫です。

## 5. ローカル DB の初期化手順

```bash
# DB リセット（pgvector 拡張の再作成が必要）
bunx prisma db push --force-reset

# pgvector 拡張を再作成
PGPASSWORD=postgres psql -h localhost -p 5434 -U postgres -d anoni \
  -c 'CREATE EXTENSION IF NOT EXISTS vector;'

# スキーマ反映 + シード
bunx prisma db push --accept-data-loss
bunx prisma db seed
```

## まとめ

- Prisma v7 の `engineType="client"` は破壊的変更で、`accelerateUrl` か `adapter` が必須になった
- `DATABASE_URL` のプロトコルでランタイム分岐するのが一番シンプル
- `eval(require())` はハックだけど、Workers ビルドとローカル開発を両立させるにはとりあえず使える
- `seed.ts` は bun 直接実行なので通常の import で OK
- ローカル DB をリセットしたら pgvector 拡張の作り直しを忘れずに（ここ地味に大事です）

## 参考リンク

- [Prisma: Driver adapters](<https://www.prisma.io/docs/orm/overview/databases/database-drivers>)
- [Prisma: Cloudflare Workers での利用](<https://www.prisma.io/docs/orm/prisma-client/deployment/edge/deploy-to-cloudflare>)
- [Bun + Prisma 7 環境構築ガイド（別記事）](<https://kt-tech.blog/blogs/bun-prisma7-setup-guide>)
- [Neon → Prisma Postgres 移行とローカル開発環境の構築（別記事）](<https://kt-tech.blog/blogs/neon-to-prisma-postgres-migration>)
