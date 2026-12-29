# 【設定・環境構築】GitHub Actions で Cloudflare Workers への CI/CD パイプラインを構築する

- URL: https://kt-tech.blog/blogs/github-actions-cloudflare-cicd
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-26
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Cloudflare

## この記事でわかること

- develop への push で自動デプロイするワークフローの完全な定義例
- workflow_dispatch の手動ボタンが UI に出てこない理由（main にファイルが必要）
- concurrency でデプロイの競合を防ぐ設定
- gh secret set でトークンを履歴に残さない渡し方

## 前提

GitHub リポジトリと Cloudflare アカウント（API Token 作成権限）。wrangler での手動デプロイがすでに成功している状態から始めます。

> **メモ**
>
> GitHub Actions で Cloudflare Workers への自動デプロイと手動デプロイを作った手順をまとめました。`workflow_dispatch` の制約や `concurrency` の設定とか、実際にハマったところも書いています。

## はじめに

Cloudflare Workers へのデプロイを毎回手でやるのは正直めんどくさいです。なので GitHub Actions で下記をできるようにします。

- `develop` ブランチへの push で dev 環境に自動デプロイ
- Actions UI から任意のブランチを選んで手動デプロイ

---

## 1. ワークフロー定義

```yaml
name: Deploy to Cloudflare Workers

on:
  push:
    branches:
      - develop
  workflow_dispatch: # 手動トリガー

jobs:
  deploy:
    name: Build & Deploy (dev)
    runs-on: ubuntu-latest
    timeout-minutes: 15
    concurrency:
      group: deploy-dev
      cancel-in-progress: true
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup bun
        uses: oven-sh/setup-bun@v2

      - name: Install dependencies
        run: bun install --frozen-lockfile

      - name: Generate Prisma Client
        run: bunx prisma generate

      - name: Build (OpenNext for Cloudflare)
        run: npx opennextjs-cloudflare build

      - name: Deploy to Cloudflare Workers
        run: npx wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

## 2. GitHub Secrets の設定

GitHub CLI からも設定できます。

```bash
# 値をタイプする（入力後に Ctrl-D）
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
```

> **注意**
>
> `--body "トークン"` で渡すと、<strong>シェルの履歴（</strong><strong>`.zsh_history`</strong><strong> とか）にトークンがそのまま残ります</strong>。上みたいに引数なしで実行して標準入力から渡すか、`gh secret set NAME < token.txt` のようにファイル経由にしてください。

> **Tips**
>
> Cloudflare API Token には <strong>Workers 用の権限</strong> が要ります。Account Settings → API Tokens から「Edit Cloudflare Workers」テンプレートで作るのが楽です。

## 3. concurrency 設定

ここは `concurrency` ブロックが大事です。

```yaml
concurrency:
  group: deploy-dev
  cancel-in-progress: true
```

- `group: deploy-dev` → 同じグループのジョブは同時に走らない
- `cancel-in-progress: true` → 新しい push が来たら、走っているデプロイをキャンセルする

## 4. workflow_dispatch のボタンが出てこない問題

> **注意**
>
> `workflow_dispatch` トリガーは、<strong>デフォルトブランチ（普通は main）にワークフローファイルが無いと、Actions UI に手動実行ボタンが出てきません。</strong>

なので、`develop` ブランチにだけワークフローがある状態だと、UI から手動実行できないんですよね(ボタンどこ..?ってなります)。まず `main` にワークフローファイルをマージしておく必要があります。

マージしたあとは、UI から好きなブランチを選んでデプロイできるようになります。

## 5. ビルドステップのポイント

- `bun install --frozen-lockfile` → CI でも同じ依存が入るようにする
- `bunx prisma generate` → ビルドの前に必須（Prisma Client を生成する）
- `timeout-minutes: 15` → 固まったときに延々と走り続けないように

## まとめ

- `develop` push で自動デプロイ、`workflow_dispatch` で手動デプロイ
- `concurrency` でデプロイがぶつからないようにする
- `workflow_dispatch` は main にワークフローが無いと UI にボタンが出ない
- Secrets は `gh secret set` で設定できる。ただし<strong>値を引数で渡さない</strong>（履歴に残る）

## 参考リンク

- [GitHub Actions: workflow_dispatch](<https://docs.github.com/actions/reference/events-that-trigger-workflows#workflow_dispatch>)
- [GitHub Actions: concurrency](<https://docs.github.com/actions/using-jobs/using-concurrency>)
- [Cloudflare: wrangler の CI/CD](<https://developers.cloudflare.com/workers/wrangler/ci-cd/>)
- [Next.js アプリを OpenNext で Cloudflare Workers にデプロイする（別記事）](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>)
