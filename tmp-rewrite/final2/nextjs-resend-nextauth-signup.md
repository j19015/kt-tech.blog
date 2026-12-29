# 【実装】Next.js + Resend + NextAuth v5 でメール認証付きサインアップフローを実装

- URL: https://kt-tech.blog/blogs/nextjs-resend-nextauth-signup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-06
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Next.js, TypeScript

## この記事でわかること

- メールのみ入力 → 認証メール → パスワード設定 → 自動ログインの実装全体
- VerificationToken を複数の経路で使うとき、すべてで期限を検証しないと穴になるという話
- Google アカウントの自動リンクを安全にやるための 2 つの条件
- NextAuth v5 で未認証メールをブロックするカスタムエラーの書き方

## 前提

Next.js 15 以上（App Router）、NextAuth v5 + PrismaAdapter が設定済みであること。Resend のアカウントとドメイン認証が済んでいること。

> **メモ**
>
> Next.js App Router + NextAuth v5 + Resend でメール認証付きのサインアップフローを作ったので、その実装をまとめます。メール入力 → 認証メール → パスワード設定 → 自動ログインという流れです。

## はじめに

ユーザー登録のときにメールアドレスの認証を必須にしたいことって割と多いと思います。NextAuth v5 には、メールのリンクでログインする方式（Resend などの Email プロバイダー）なら組み込みであります。ただ、パスワードでログインする方式（Credentials）のメール認証は用意されていないので、自前で作る必要があります。今回はメール送信に Resend を使って、認証トークンベースのフローにしました。

> **ポイント**
>
> <strong>2026 年時点の補足</strong>: Auth.js（NextAuth）は 2025 年 9 月に Better Auth チームの管理下に移っていて、今はセキュリティ修正と緊急対応だけを続けるメンテナンス体制になっています。既存の NextAuth v5 プロジェクトはそのまま使い続けられますが、これから認証基盤を選ぶなら Better Auth も候補に入れてみてください。

---

## 全体のフロー

```mermaid
sequenceDiagram
    actor U as ユーザー
    participant F as フロント
    participant A as API
    participant M as Resend

    U->>F: メールアドレスを入力（パスワードなし）
    F->>A: POST /api/auth/signup
    A->>A: ユーザー作成 + 認証トークン生成
    A->>M: 認証メール送信
    M-->>U: メール到着
    U->>A: GET /api/auth/verify-email?token=...
    A->>A: トークン検証 + emailVerified を更新
    A-->>U: /set-password へリダイレクト
    U->>A: POST /api/auth/set-password
    A->>A: 期限を再検証 + ハッシュして保存
    A-->>F: email を返す
    F->>F: signIn() で自動ログイン
```

## 1. バリデーションスキーマの定義

フロントエンド用とAPI用でスキーマは分けつつ、共通部分は変数に切り出しておきます。

```typescript
// lib/validations/auth.ts
import { z } from "zod";

// サインアップ: メールのみ
export const signupSchema = z.object({
  email: z.email("正しいメールアドレスを入力してください"),
});

// パスワード設定: フロントエンド用（確認入力あり）
const passwordSchema = z.string().min(8, "8文字以上");

export const setPasswordSchema = z.object({
  password: passwordSchema,
  confirmPassword: z.string().min(1, "確認用パスワードを入力"),
}).refine((data) => data.password === data.confirmPassword, {
  message: "パスワードが一致しません",
  path: ["confirmPassword"],
});

// パスワード設定: API用（トークン含む）
export const setPasswordApiSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});
```

> **Tips**
>
> `passwordSchema` を変数に切り出しておくと、フロントエンドと API で同じバリデーションルールを使い回せます。

## 2. サインアップ API（メールのみ）

```typescript
// app/api/auth/signup/route.ts
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { sendVerificationEmail } from "@/services/email";

export async function POST(request: Request) {
  const { email } = await request.json();

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    if (existingUser.emailVerified) {
      return NextResponse.json(
        { error: "このメールアドレスは既に登録されています" },
        { status: 409 }
      );
    }
    // 未認証ユーザーは削除して再登録を許可
    await prisma.verificationToken.deleteMany({ where: { identifier: email } });
    await prisma.user.delete({ where: { email } });
  }

  // パスワードなしでユーザー作成
  await prisma.user.create({ data: { email } });

  // 認証トークン生成
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.verificationToken.create({
    data: { identifier: email, token, expires },
  });

  // リンク先は環境変数で固定する（Origin ヘッダーは送る側が書き換えられる）
  const baseUrl = process.env.APP_URL || "http://localhost:3000";

  try {
    await sendVerificationEmail(email, token, baseUrl);
  } catch {
    await prisma.verificationToken.delete({ where: { token } });
    await prisma.user.delete({ where: { email } });
    return NextResponse.json(
      { error: "メールの送信に失敗しました" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
```

> **Tips**
>
> 未認証の既存ユーザーは消して、再登録できるようにしています。メール送信に失敗したときは、ユーザーとトークンを巻き戻します。

> **重要**
>
> <strong>認証メールのリンク先を、リクエストのヘッダーから作らないでください。</strong>最初に公開したコードは `Origin` ヘッダーを使っていました。これだと、他人のメールアドレスと偽の `Origin` でこの API を叩くだけで、偽サイトへのリンクに本物のトークンが付いたメールを送れてしまいます。本番では `APP_URL`（例: `https://your-domain.com`）を必ず設定してください。

## 3. メール認証 API

```typescript
// app/api/auth/verify-email/route.ts
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(new URL("/verify-email?error=missing-token", request.url));
  }

  const verificationToken = await prisma.verificationToken.findUnique({ where: { token } });
  if (!verificationToken) {
    return NextResponse.redirect(new URL("/verify-email?error=invalid-token", request.url));
  }

  if (verificationToken.expires < new Date()) {
    await prisma.verificationToken.delete({ where: { token } });
    return NextResponse.redirect(new URL("/verify-email?error=expired-token", request.url));
  }

  // emailVerified を更新
  await prisma.user.update({
    where: { email: verificationToken.identifier },
    data: { emailVerified: new Date() },
  });

  // パスワード設定ページへリダイレクト（トークンは再利用）
  return NextResponse.redirect(new URL(`/set-password?token=${token}`, request.url));
}
```

## 4. パスワード設定 API

```typescript
// app/api/auth/set-password/route.ts
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { setPasswordApiSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = setPasswordApiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const { token, password } = parsed.data;
  const verificationToken = await prisma.verificationToken.findUnique({ where: { token } });
  if (!verificationToken) {
    return NextResponse.json({ error: "無効なトークンです" }, { status: 400 });
  }

  // 有効期限を必ず検証する（verify-email 側と同じチェックをここでも行う）
  if (verificationToken.expires < new Date()) {
    await prisma.verificationToken.delete({ where: { token } });
    return NextResponse.json(
      { error: "トークンの有効期限が切れています。もう一度登録してください" },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: verificationToken.identifier },
  });
  if (!user || user.password) {
    return NextResponse.json({ error: "無効なリクエストです" }, { status: 400 });
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  await prisma.user.update({
    where: { email: verificationToken.identifier },
    data: { password: hashedPassword },
  });
  await prisma.verificationToken.delete({ where: { token } });

  // email を返して自動ログインに使用
  return NextResponse.json({ success: true, email: user.email });
}
```

> **重要**
>
> <strong>有効期限のチェックは絶対に落とさないでください。</strong> verify-email 側にだけ `expires` チェックを書いて set-password 側で省くと、認証メールのリンクを一回開いた人は、24 時間の期限を過ぎてもずっとパスワードを設定できてしまいます（これは普通に穴です）。トークンを受け取る経路が複数あるなら、全部の経路で同じチェックを通しましょう。

## 5. NextAuth でメール未認証をブロック

```typescript
// lib/auth.ts
import NextAuth, { CredentialsSignin } from "next-auth";

// カスタムエラークラス
class EmailNotVerifiedError extends CredentialsSignin {
  code = "EMAIL_NOT_VERIFIED";
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  // ...省略
  providers: [
    Credentials({
      async authorize(credentials) {
        const user = await prisma.user.findUnique({
          where: { email: credentials.email as string },
        });
        if (!user?.password) return null;

        const isValid = await bcrypt.compare(
          credentials.password as string,
          user.password
        );
        if (!isValid) return null;

        // メール未認証はエラー
        if (!user.emailVerified) {
          throw new EmailNotVerifiedError();
        }

        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
});
```

> **Tips**
>
> NextAuth v5 では `CredentialsSignin` を継承したカスタムエラークラスで `code` プロパティを設定しておくと、クライアント側で `error` や `code` として受け取れます。地味に便利です。

## 6. フロントエンドでのエラーハンドリング

ts-pattern を使うと、ログイン結果の分岐がかなりスッキリ書けます。

```typescript
import { match, P } from "ts-pattern";

const result = await signIn("credentials", {
  email, password, redirect: false,
});

match(result)
  .with({ error: P.nullish }, () => {
    router.push("/chat?logged_in=true");
  })
  .with(
    P.union({ code: "EMAIL_NOT_VERIFIED" }, { error: "EMAIL_NOT_VERIFIED" }),
    () => {
      setServerError("メールアドレスが認証されていません");
    }
  )
  .otherwise(() => {
    setServerError("メールアドレスまたはパスワードが正しくありません");
  });
```

## 7. Google アカウントの自動リンク

メールで登録済みのユーザーが、後から Google でログインしようとすると OAuthAccountNotLinked エラーになります。別プロバイダのアカウントを勝手に同じユーザーに繋がないように、NextAuth がわざと止めています。<strong>無条件に自動リンクすると、アカウントを乗っ取られる危険があります</strong>。なので、リンクしてよい条件をはっきり決めたうえで、signIn コールバックに書きます。

```typescript
callbacks: {
  async signIn({ user, account, profile }) {
    if (account?.provider !== "google") return true;

    // 条件1: Google 側でメールが検証済みであること。
    // email_verified が false の Google アカウント（Workspace 等）が存在するため、
    // ここを省くと「他人のメールアドレスを名乗る Google アカウント」で
    // 既存ユーザーにログインできてしまう。
    if (profile?.email_verified !== true || !user.email) return false;

    const existingUser = await prisma.user.findUnique({
      where: { email: user.email },
      include: { accounts: true },
    });

    // 既存ユーザーがいなければ通常の新規作成フローに任せる
    if (!existingUser) return true;

    // 条件2: 自アプリ側でもメール確認済みであること。
    // 未確認のまま残っているレコードにはリンクさせない。
    if (!existingUser.emailVerified) return false;

    const hasGoogle = existingUser.accounts.some(
      (acc) => acc.provider === "google"
    );
    if (!hasGoogle) {
      await prisma.account.create({
        data: {
          userId: existingUser.id,
          type: account.type,
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          access_token: account.access_token,
          expires_at: account.expires_at,
          token_type: account.token_type,
          scope: account.scope,
          id_token: account.id_token,
        },
      });
    }
    return true;
  },
}
```

> **注意**
>
> `signIn` が `false` を返すと、NextAuth は `AccessDenied` としてエラーページに飛ばします。「先にメールアドレスの確認を済ませてください」と案内できるように、`pages.error` にカスタムページを用意しておくと親切です。

## Tips

> **Tips**
>
> `middleware.ts` で `/verify-email` と `/set-password` を publicPaths に追加するのを忘れずに。未認証のユーザーが開くページなので。

> **Tips**
>
> HTML メールでは `display: flex` が使えません（まさかの table レイアウト）。レイアウトは table ベース、中央寄せは `line-height` + `text-align: center` でやります。

> **Tips**
>
> パスワード設定後の自動ログインでは `signIn` の `redirect: false` を使って、成功したら `router.push` で遷移させます。Toast は URL パラメータを見て出すのがスッキリしていておすすめです。

## 参考リンク

- [Auth.js ドキュメント](<https://authjs.dev/>)
- [Resend SDK](<https://resend.com/docs/send-with-nodejs>)
- [ts-pattern](<https://github.com/gvergnaud/ts-pattern>)
- [Resend × Cloudflare で独自ドメインメール送信を最速セットアップ（別記事）](<https://kt-tech.blog/blogs/resend-cloudflare-domain-email>)

## まとめ

メールだけ入力 → 認証メール → パスワード設定 → 自動ログインのフローを作り、未認証のメールは `CredentialsSignin` を継承したカスタムエラーで弾くようにしました。Google OAuth と共存させるときは、Google 側の `email_verified` と自アプリ側の `emailVerified` を両方確認してから繋いでください。
