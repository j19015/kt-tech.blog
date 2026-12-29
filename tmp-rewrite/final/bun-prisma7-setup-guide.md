# 【設定・環境構築】Bun + Prisma 7 環境構築ガイド（PrismaPg adapter / seed / migrate）

- URL: https://kt-tech.blog/blogs/bun-prisma7-setup-guide
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築

## この記事でわかること

- Prisma 7 で必須になったドライバアダプター（PrismaPg）の渡し方
- seed 設定が package.json から prisma.config.ts に移ったこと（移し忘れると黙って何も起きない）
- seed ファイルでアプリ本体の prisma インスタンスを使えない理由と回避策
- Bun でのコマンド一覧と、最初に踏む 3 つのエラー

## 前提

Bun 1.x 以上、Prisma 7.x（@prisma/adapter-pg が必須）、PostgreSQL 16（ローカルは Docker 推奨）。

> **メモ**
>
> Bun環境でPrisma 7（PrismaPg adapter必須）を使うときのセットアップ手順と、ハマりどころをまとめました。

## はじめに

Prisma 7でドライバアダプター（PrismaPgとか）が必須になって、PrismaClientの初期化の仕方が変わりました。しかもBunランタイムだと、Node.jsのときとはまた違うハマりポイントがあるんですよね...。

## 1. PrismaClientの初期化

Prisma 7では、PrismaClientにadapterを渡さないといけません。

```typescript
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });
export default prisma;
```

> **注意**
>
> Prisma 6 以前の `new PrismaClient()` だけだとエラーになります（「PrismaClient needs non-empty PrismaClientOptions」）。adapter は忘れずに渡しましょう。

## 2. prisma.config.ts（Prisma 7の新設定）

Prisma 7 では、接続先の URL も `schema.prisma` ではなく `prisma.config.ts` の `datasource.url` に書きます。Prisma 7 は `.env` を自動で読みませんが、Bun が読み込むので、このファイルに `dotenv` は要りません。

```typescript
import path from "node:path";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    path: "prisma/migrations",
    seed: "bun ./prisma/seed.ts",  // ← Bun用のseed設定
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
```

> **注意**
>
> Prisma 7 では `package.json` の `prisma.seed` は無視されます。`prisma.config.ts` の `migrations.seed` に書いてください。設定を移し忘れても<strong>エラーが出ないまま何も実行されない</strong>ので、かなり気づきにくいです（これはちょっと意地悪）。

## 3. Seedファイル

seedファイルでもadapterが必要です。アプリ本体のprismaインスタンス（@/lib/prisma）はNext.jsのモジュール解決に頼っているので、seed用には別でPrismaClientを作ります。

```typescript
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import "dotenv/config";  // .envを直接読み込む

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  // upsertでべき等にシード
  await prisma.character.upsert({
    where: { slug: "char-a" },
    update: { name: "キャラA", ... },
    create: { slug: "char-a", name: "キャラA", ... },
  });
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```

## 4. コマンドまとめ

```bash
# マイグレーション作成・適用
bun prisma migrate dev --name add_feature

# シード実行
bun prisma db seed

# Prisma Studio（DB確認GUI）
bun prisma studio

# スキーマからクライアント再生成
bun prisma generate
```

## トラブルシューティング

> **重要**
>
> `PrismaClient needs non-empty PrismaClientOptions` → adapter の渡し忘れです。`PrismaPg` adapter を import して渡しましょう。

> **重要**
>
> `prisma db seed` を実行しても何も起きない → `package.json` ではなく `prisma.config.ts` に seed 設定を書きます（Prisma 7）

> **重要**
>
> `Foreign key constraint violated` → JWT のユーザー ID が DB に無い状態です。DB を作り直したのに、古いセッションがブラウザに残っているのが原因です。セッションをクリアして再ログインすれば直ります。

## まとめ

Prisma 7ではPrismaPg adapterが必須なので、アプリ本体とseedの両方に渡します。seedの設定はpackage.jsonからprisma.config.tsのmigrations.seedに移しておきましょう。seedファイルではNext.jsのモジュール解決が使えないので、`dotenv/config` で直接 `.env` を読みます。

## 参考リンク

- [Prisma: Driver adapters](<https://www.prisma.io/docs/orm/overview/databases/database-drivers>)
- [Prisma: prisma.config.ts](<https://www.prisma.io/docs/orm/reference/prisma-config-reference>)
- [Prisma v7 の engineType="client" でローカル/Workers 環境を両立させる（別記事）](<https://kt-tech.blog/blogs/prisma-v7-engine-client-workers>)
- [Neon → Prisma Postgres 移行とローカル開発環境の構築（別記事）](<https://kt-tech.blog/blogs/neon-to-prisma-postgres-migration>)
