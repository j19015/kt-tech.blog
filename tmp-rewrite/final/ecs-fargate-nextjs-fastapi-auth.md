# 【設計】ECS Fargate + Next.js + FastAPI のアクセス制御設計 — SSR内部通信の認証をどう解決するか

- URL: https://kt-tech.blog/blogs/ecs-fargate-nextjs-fastapi-auth
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-21
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: Next.js, FastAPI, AWS, Python

## この記事でわかること

- ALB が付与する x-amzn-oidc-data ヘッダーが、SSR の内部通信だけ届かない理由
- middleware / Server Component / CSR の3つで認可チェックを置いたときの差
- x-internal-api-key で SSR の内部通信を「信頼された経路」として扱う設計

## 前提

AWS ECS Fargate + ALB（Cognito OIDC 認証）/ Next.js 16（App Router、standalone、basePath あり）/ FastAPI / 同一 VPC 内で Cloud Map 経由のサービス間通信

> <strong>概要</strong>: AWS ALB + Cognito OIDC で認証しているNext.js + FastAPIの構成で、SSRの内部通信にだけ認証ヘッダーが届かない問題をどう解決したかの話です。Next.js middleware / Server Component / CSR の3パターンを比べて、どれにしたかまでを残しておきます。

## はじめに

AWS ECS Fargate上でNext.js（フロントエンド）とFastAPI（バックエンド）を動かして、ALB + Cognito + Entra IDでOIDC認証をしている環境に、「許可されたメールアドレスだけアクセスできる」というアクセス制御を入れることになりました。

要件はシンプルなんですが、SSR（Server Side Rendering）の内部通信はALBを通らないので、認証ヘッダーがそもそも届きません。これが地味に厄介でした。

## 通信経路の整理

リクエストの経路は、CSRとSSRで下記の2つに分かれます。

### ブラウザ → ALB → バックエンド（CSR）

ブラウザからのAPI呼び出しはALBを通ります。ALBはCognito認証のあとに `x-amzn-oidc-data` ヘッダー（JWT）を勝手に付けてくれるので、バックエンドはこのJWTからメールアドレスを取れます。

### Next.js SSR → バックエンド（内部通信）

一方、Server Componentからのデータ取得はECS内部のCloud Map DNS経由で直接バックエンドにつなぎます。ALBを通らないので、`x-amzn-oidc-data` ヘッダーは付いていません。

```mermaid
flowchart LR
    B["ブラウザ"] -->|CSR| ALB["ALB<br>Cognito OIDC"]
    ALB -->|ヘッダーあり| API["FastAPI"]
    SSR["Next.js SSR"] -.->|Cloud Map<br>ヘッダーなし| API
```

この「SSRの内部通信にはOIDCヘッダーがない」というのが、今回の設計で一番の悩みどころでした。

## 検討した3つのパターン

### パターンA: Next.js middleware で認可チェック

middleware.tsで全リクエストを受けて、`x-amzn-oidc-data` からメールを取り出し、バックエンドの `/auth/check` に内部通信で問い合わせる方式です。

> **ポイント**
>
> <strong>この却下理由は書いた時点のものです。</strong>Next.js 15.5 で <strong>Node.js runtime の middleware が stable</strong> になっていて、middleware ファイルに `export const runtime = 'nodejs'` を書けば Node.js API や `api-server.ts` も使えます。なお Next.js 16 では `middleware.ts` が非推奨になり、`proxy.ts` に改名されました。<strong>proxy は Node.js runtime 固定</strong>で、Edge を使いたいときだけ `middleware.ts` を残します。とはいえ下記の basePath の二重化や実装のややこしさは残るので、Server Component を選んだ判断自体は変わらないかなと思います。

<strong>問題点:</strong>

- middlewareは既定でEdge Runtimeで動作し、`api-server.ts`（Node.js Runtime）を直接importできない
- 内部通信用のfetchを別で書く必要があって、ヘッダーの転送やエラー処理がややこしくなる
- basePath（`/sm`）の二重化問題が発生しやすい
- 実際にstg環境で問題がいくつも出て、デプロイできなくなった

### パターンB: CSR コンポーネントで認可チェック

`layout.tsx`に`<Authenticator>`クライアントコンポーネントを置いて、`useEffect`でマウントしたあとにブラウザからALB経由で`/auth/check`を呼ぶ方式です。

実装は一番シンプルで、SSR内部通信の問題とはそもそも無関係です。その代わり、SSRのデータフェッチが認可チェックより先に走ってしまうのと、ローディング表示が一瞬挟まるのがデメリットです。

### パターンC: Server Component（layout.tsx）で認可チェック【採用】

ルートの`layout.tsx`をasync関数にして、`headers()`で`x-amzn-oidc-data`を取ってメールを取り出し、`api-server.ts`経由でバックエンドに許可されているかを聞く方式です。

Node.js Runtimeで動くので、`api-server.ts`をそのままimportできます。Edge Runtimeの制約もbasePathの問題もありません。

> **注意**
>
> <strong>layout.tsx のチェックだけで守り切れるわけではありません。</strong>最初は「許可されていないユーザーには、ページのレンダリング自体が走らない」と書いていましたが、誤りでした。layout で弾いても、その下の page の処理は止まりません。それに layout はクライアント側の画面遷移では再実行されないので、毎回チェックされるわけでもないです。[Next.js の公式ドキュメント](<https://nextjs.org/docs/app/guides/authentication#layouts-and-auth-checks>) は、データを取る処理の近くで確認するようすすめています。この構成だと SSR の内部通信はバックエンドの認証をスキップするので、page やデータ取得の関数でも `checkAuth()` を呼んでおく方が安全です。

## 比較表

| 評価軸 | A: middleware | B: CSR | C: Server Component |
| --- | --- | --- | --- |
| セキュリティ | 高 | 中 | 高 |
| UX | コンテンツ見えない | ローディング挟む | コンテンツ見えない |
| 実装の複雑さ | 高 | 低 | 低〜中 |
| SSR内部通信 | fetchを別途実装 | 無関係 | api-server.ts流用 |
| Edge Runtime制約 | あり | なし | なし |

## 採用した設計: x-internal-api-key パターン

最終的にパターンCにして、SSRの内部通信は共有の秘密鍵（`x-internal-api-key`）で「信頼できる内部通信」と見分ける設計にしました。

バックエンドの認証ミドルウェアは、リクエストを下記の順で判定します。

1. `x-internal-api-key` がある → 信頼された内部通信、認証スキップ
1. `x-amzn-oidc-data` がある → JWT検証 → メール抽出 → 許可リストチェック
1. どちらもない → 401

フロントエンドでは、`layout.tsx`で`headers()`からOIDCヘッダーを取って、`api-server.ts`経由でバックエンドに認可チェックをしています。

```typescript
// (authenticated)/layout.tsx
export default async function AuthenticatedLayout({ children }) {
  const { authorized, is_admin } = await checkAuth();
  if (!authorized) redirect("/unauthorized");

  return (
    <AuthProvider isAdmin={is_admin ?? false}>
      <Header />
      <main>{children}</main>
    </AuthProvider>
  );
}
```

## Edge RuntimeとNode.js Runtimeの違い

ちなみにNext.jsにはサーバー側の実行環境が2つあります。

- <strong>Edge Runtime</strong>: 軽量だが制約あり。`fs`、`net`等のNode.js APIが使えない。middlewareはデフォルトでこちら
- <strong>Node.js Runtime</strong>: フル機能。Server Components、API Routesはこちら

middlewareからは`api-server.ts`を直接importできないんですが、layout.tsx（Server Component）は同じNode.js Runtimeなのでそのまま使えます。

## Tips

- ALBの`x-amzn-oidc-data`はALB→ターゲット間でのみ付与されるので、SSR内部通信では使えません
- `x-internal-api-key`はECSの内部通信でだけ使い、セキュリティグループで外からのアクセスを塞いでいる前提です
- Server ComponentのルートグループでCSR/SSRの認証パスを分けておくと見通しがいいです
- `x-internal-api-key` の実体は Secrets Manager に置いて、タスク定義の `secrets` から渡します。環境変数に直書きすると、タスク定義の履歴にずっと残っちゃうので注意です

## まとめ

SSRの内部通信にはALBのOIDCヘッダーが届かないので、`x-internal-api-key`で「信頼済み」として扱う形に落ち着きました。認可チェックの場所は、Next.js middlewareだとEdge Runtimeの制約があるので、Server Component（layout.tsx）に置くのが一番シンプルでした。

## 参考リンク

- [ALB の OIDC 認証と x-amzn-oidc-* ヘッダー（AWS 公式）](<https://docs.aws.amazon.com/elasticloadbalancing/latest/application/listener-authenticate-users.html>)
- [Next.js: Middleware の Node.js runtime](<https://nextjs.org/docs/app/api-reference/file-conventions/middleware#runtime>)
- [Next.js: headers()](<https://nextjs.org/docs/app/api-reference/functions/headers>)

同じ ECS + FastAPI 構成での設計はこちらでも書いています。

- [Claude Desktop 想定の公式 MCP Server を Web サービスから使う](<https://kt-tech.blog/blogs/claude-desktop-mcp-web-service-sidecar>)
