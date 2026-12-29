# 【トラブルシューティング】Cloudflare Pages デプロイCI/CDで踏んだ地雷5選

- URL: https://kt-tech.blog/blogs/cloudflare-pages-cicd-pitfalls
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-20
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Cloudflare, Next.js

## この記事でわかること

- next-on-pages に --skip-build を付けると壊れる理由（出力先が違う）
- peer dependency conflict が CI だけで起きる原因と .npmrc での回避
- nodejs_compat 未設定で 503、ランタイム環境変数未設定で 500 になる切り分け
- 日本語コミットメッセージだけでデプロイが拒否される件

## 前提

Next.js を Cloudflare Pages に GitHub Actions でデプロイしようとしていること。なお next-on-pages は現在非推奨です（本文冒頭の注記を参照）。

> 📌 <strong>概要</strong>: Cloudflare PagesにNext.jsをGitHub Actions経由でデプロイするCI/CDを組んだときに踏んだ地雷を5つ紹介します。`.vercel/output`が見つからない、peer dep conflict、nodejs_compat未設定、環境変数の罠、日本語コミットメッセージの拒否とか、出たエラーと解決策を全部まとめました。

## はじめに

Cloudflare PagesへのNext.jsのデプロイをGitHub Actionsで自動化しようとしたら、ビルドは通るのにデプロイが通らない、デプロイは通るのにサイトが動かない、みたいな問題に連続で当たりました...笑

1つずつ潰していった記録をまとめておきます。

> **注意**
>
> <strong>これは 2026 年 3 月時点の記録です。</strong>今は `@cloudflare/next-on-pages` が<strong>非推奨</strong>になっていて、Cloudflare は OpenNext アダプタへの移行を案内しています。これから新しく組むなら [OpenNext で Workers にデプロイする手順](<https://kt-tech.blog/blogs/nextjs-opennext-cloudflare-deploy>) の方を見てください。ただ、<strong>地雷 3・4・5（nodejs_compat、ランタイム環境変数、コミットメッセージ）は今でも普通に踏みます</strong>。

## 地雷1: .vercel/output/config.json が見つからない

### エラー

```text
⚡️ Could not read the '.vercel/output/config.json' file.
⚡️ Please report this at https://github.com/cloudflare/next-on-pages/issues.
```

### 原因

`npm run build`（= `next build`）は`.next/`に出力します。一方で`@cloudflare/next-on-pages --skip-build`は`.vercel/output/`がある前提なので、この2つは噛み合わないんですよね。

### 解決策

`--skip-build`を外して、`next-on-pages`にビルドを丸ごと任せればOKです。

```yaml
# ❌ NG: 2段階ビルド
- run: npm run build
- run: npx @cloudflare/next-on-pages --skip-build

# ✅ OK: next-on-pagesに一括
- run: npx @cloudflare/next-on-pages
  env:
    NOTION_API_KEY: ${{ secrets.NOTION_API_KEY }}
```

## 地雷2: peer dependency conflict（ERESOLVE）

### エラー

```text
npm error ERESOLVE could not resolve
npm error peer next@"~15.0.8 || ~15.1.12" from @opennextjs/cloudflare@1.17.1
```

### 原因

`next-on-pages`は内部で`npx vercel build`を実行し、そこで`npm install`が走ります。このとき`.npmrc`の`legacy-peer-deps`設定が効かなくて、peer dependency conflictが起きていました。

あと、もう使っていない`@opennextjs/cloudflare`が`package.json`に残っていたのも原因の一つでした(消し忘れ...)。

### 解決策

1. 不要な依存を削除（`@opennextjs/cloudflare`, `esbuild`等）
1. `.npmrc`ファイルをプロジェクトルートに追加

```javascript
legacy-peer-deps=true
```

これで`vercel build`の中の`npm install`でもlegacy-peer-depsが効くようになります。

## 地雷3: nodejs_compat 未設定で503

### エラー

サイトにアクセスすると、下記のHTMLが返ってきます。

```text
Error - no nodejs_compat compatibility flag
```

### 原因

Cloudflare PagesのプロジェクトにNode.js互換フラグが設定されていないのが原因です。Next.jsはNode.js APIを使うので、これは必須です。

### 解決策

Cloudflare API経由で設定します。

```bash
curl -X PATCH "https://api.cloudflare.com/client/v4/accounts/{account_id}/pages/projects/{project_name}" \
  -H "Authorization: Bearer {api_token}" \
  -H "Content-Type: application/json" \
  -d '{"deployment_configs":{"production":{"compatibility_flags":["nodejs_compat"],"compatibility_date":"2024-09-23"}}}'
```

ダッシュボードからでも設定できます: Workers &amp; Pages → プロジェクト → Settings → Functions → Compatibility flags

## 地雷4: Pages環境変数が未設定で500

### エラー

TOPページは表示されるのに、記事詳細ページだけ`Internal Server Error`になります。

### 原因

GitHub Actionsのビルド時には`secrets`で環境変数を渡しているんですが、<strong>Pagesのランタイム（Worker実行時）</strong>には環境変数が入っていませんでした。Edge RuntimeのSSRはリクエストのたびにNotion APIを呼ぶので、ランタイムにも`NOTION_API_KEY`とかが必要なんですよね。

### 解決策

Cloudflare API経由でPagesの環境変数を設定します。

```bash
curl -X PATCH "https://api.cloudflare.com/client/v4/accounts/{account_id}/pages/projects/{project_name}" \
  -H "Authorization: Bearer {api_token}" \
  -H "Content-Type: application/json" \
  -d '{"deployment_configs":{"production":{"env_vars":{"NOTION_API_KEY":{"value":"[API_KEY]","type":"secret_text"},"NOTION_DATABASE_ID":{"value":"[DB_ID]","type":"plain_text"}}}}}'
```

> **重要**
>
> <strong>ビルド時の環境変数（GitHub Secrets）とランタイムの環境変数（Pages Settings）は別物です。</strong>両方設定しないとダメです。ビルドは通るのにページを開くと 500、というときはまずこれを疑ってみてください。

## 地雷5: 日本語コミットメッセージで deploy 失敗

### エラー

```text
A request to the Cloudflare API failed.
Invalid commit message, it must be a valid UTF-8 string. [code: 8000111]
```

### 原因

`wrangler pages deploy`はgitのコミットメッセージを勝手に拾ってCloudflare APIに送っています。で、日本語のコミットメッセージだとCloudflare API側で弾かれるみたいです。

### 解決策

`--commit-message`オプションで、ASCII文字だけのメッセージを明示的に渡してあげます。

```yaml
- name: Deploy to Cloudflare Pages
  run: npx wrangler pages deploy .vercel/output/static \
    --project-name=my-project \
    --commit-dirty=true \
    --commit-message="deploy ${{ github.sha }}"
```

## 最終的なワークフロー

```yaml
name: Deploy to Cloudflare Pages
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci --legacy-peer-deps
      - name: Build for Cloudflare Pages
        run: npx @cloudflare/next-on-pages
        env:
          NOTION_API_KEY: ${{ secrets.NOTION_API_KEY }}
          NOTION_DATABASE_ID: ${{ secrets.NOTION_DATABASE_ID }}
      - name: Deploy
        run: npx wrangler pages deploy .vercel/output/static --project-name=my-project --commit-dirty=true --commit-message="deploy ${{ github.sha }}"
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

## Tips

> **Tips**
>
> <strong>`.npmrc`</strong><strong> はプロジェクトルートに置きましょう。</strong>`vercel build` が内部で `npm install` を走らせるときにも読み込まれます

> **Tips**
>
> <strong>`nodejs_compat`</strong><strong> と環境変数は、設定しても再デプロイしないと反映されません。</strong>設定を直したのに直らないときは、大体これが原因です

> **Tips**
>
> <strong>`--commit-dirty=true`</strong><strong> を付けないと警告が出ます。</strong>ビルドで生成したファイルが uncommitted として検出されるためです

## 参考リンク

- [Cloudflare Pages: 互換フラグ](<https://developers.cloudflare.com/workers/configuration/compatibility-flags/>)
- [wrangler pages deploy](<https://developers.cloudflare.com/workers/wrangler/commands/#pages-deploy>)
- [Cloudflare Pages × Next.js のSSR応答を66倍高速化した全記録（別記事）](<https://kt-tech.blog/blogs/cloudflare-pages-ssr-66x-speedup>)
- [Cloudflare Pages → Workers 移行で遭遇したEdge Runtime問題集（別記事）](<https://kt-tech.blog/blogs/cloudflare-edge-runtime-issues>)

## まとめ

- `next-on-pages`には`--skip-build`を付けず一括ビルドさせる
- `.npmrc`でpeer dep conflictを回避
- `nodejs_compat`フラグとランタイムの環境変数は、別で設定しないとダメ
- 日本語のコミットメッセージはwranglerで弾かれる
- 全部潰せば、割と安定したCI/CDパイプラインになります。一旦お疲れさまでした！
