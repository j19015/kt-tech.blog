// next dev でも Cloudflare のバインディング（D1 の `DB`）を使えるようにする。
// wrangler.jsonc を読み、ローカルの D1（.wrangler/ 以下の SQLite）につなぐ。本番には関係しない。
if (process.env.NODE_ENV === 'development') {
  import('@opennextjs/cloudflare')
    .then(({ initOpenNextCloudflareForDev }) => initOpenNextCloudflareForDev())
    .catch((error) => {
      // 起動できなくてもサイトは見られる。「参考になった」が出ないだけにする
      console.warn(`[next.config] initOpenNextCloudflareForDev に失敗したので D1 なしで起動する: ${error}`);
    });
}

// KaTeX の CSS とフォントを public に写す（#619）。
// 記事ページは数式のある記事だけこの CSS を <link> で読む。import すると全記事で読まれるため。
// 写し先にバージョンを入れて、ファイル名が変わらなくても長期キャッシュできるようにする。
// node_modules の katex から毎回写すので、katex を更新しても CSS と HTML の版がずれない。
// public/vendor は .gitignore 済み。
const KATEX_CSS_HREF = (() => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dist = path.join(path.dirname(require.resolve('katex/package.json')), 'dist');
  const { version } = require('katex/package.json');
  const outDir = path.join(__dirname, 'public', 'vendor', 'katex', version);
  fs.mkdirSync(path.join(outDir, 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(dist, 'katex.min.css'), path.join(outDir, 'katex.min.css'));
  // CSS の src は woff2 → woff → ttf の順で、woff2 を読めるブラウザは woff2 しか取りに行かない
  for (const file of fs.readdirSync(path.join(dist, 'fonts'))) {
    if (file.endsWith('.woff2')) {
      fs.copyFileSync(path.join(dist, 'fonts', file), path.join(outDir, 'fonts', file));
    }
  }
  return `/vendor/katex/${version}/katex.min.css`;
})();

// Noto Sans JP の @font-face を、URL の決まった1つのファイルとしても配る（#791）。
// worker/ogImages.js が Cloudflare のブラウザで OGP 画像を描くときに読む。サイト自体は styles/ のほうを使う。
// フォントの URL に ?cors を付けて、サイトが読むものとキャッシュを分ける。各拠点には、public/_headers で
// Access-Control-Allow-Origin を付ける前の応答が1年の期限で残っていて、それに当たると別のオリジンから読めない。
// public/noto-sans-jp.css は .gitignore 済み
(() => {
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, 'styles', 'noto-sans-jp.css'), 'utf8');
  fs.writeFileSync(path.join(__dirname, 'public', 'noto-sans-jp.css'), css.replaceAll('.woff2)', '.woff2?cors)'));
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  // メタデータ（title・canonical・OGP など）を、どの閲覧者にも <head> に入れて返す。
  // Next.js 15.2 からは <body> の後ろへストリームで流すのが既定で、
  // Google は <body> の canonical を無視する（Search Console で「重複」扱いになった）。
  // Pages の Edge Runtime ではこの設定が効かず、postinstall で Next.js にパッチを当てていた（#668 で廃止）
  htmlLimitedBots: /.*/,
  // ビルドごとに変わる ID。libs/notionCache.ts が Cache API のキーに混ぜて、
  // デプロイのたびに Notion を読み直す（CDN のパージでは Cache API が消えないため）
  env: {
    NOTION_CACHE_BUILD_ID: process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT || 1}`
      : String(Date.now()),
    KATEX_CSS_HREF,
  },
  experimental: {
    cpus: 1,
    workerThreads: false,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.microcms-assets.io' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'img.kt-tech.blog' },
      // 旧配信元。Notion に保存済みの URL がそのまま渡ることがあるので残す
      { protocol: 'https', hostname: 'pub-9d03846db4364486bb0806774184931a.r2.dev' },
      { protocol: 'https', hostname: 'www.notion.so' },
      { protocol: 'https', hostname: 'prod-files-secure.s3.us-west-2.amazonaws.com' },
      { protocol: 'https', hostname: 'www.google.com' },
    ],
  },
  // 一覧の「1ページ目ではないURL」を /…/page/1 に寄せる。
  // 以前はページ本体で redirect() を呼んでいたが、loading.tsx（Suspense）の内側なので
  // ヘッダーを送ったあとになり、HTTP 200 の「読み込み中...」だけのページになっていた。
  // Search Console では中身のない 200 として「クロール済み - インデックス未登録」に入る。
  // ここで書けば描画の前に 308 を返せる（#586）
  async redirects() {
    return [
      { source: '/blogs', destination: '/blogs/page/1', permanent: true },
      { source: '/categories/:categoryId', destination: '/categories/:categoryId/page/1', permanent: true },
      { source: '/tags/:tagId', destination: '/tags/:tagId/page/1', permanent: true },
      { source: '/archives/:archive', destination: '/archives/:archive/page/1', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // 取り込んだ Noto Sans JP。ファイル名が内容ハッシュなので長期キャッシュしてよい。
        // 配信環境では public/_headers（Workers の静的ファイル）が効くが、ローカルの next start でも同じになるよう
        // ここにも書いておく。
        source: '/fonts/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        // KaTeX の CSS とフォント。パスにバージョンが入っているので長期キャッシュしてよい
        source: '/vendor/katex/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // ページの HTML は Worker の手前のキャッシュ（Workers Caching）が s-maxage の間だけ持つ。
      // ページはリクエストのたびに描画する（dynamic = 'force-dynamic'）。
      //
      // Workers Caching が使う期限は、worker/index.js が下の値から作り直す（#768）。
      // ページはどれも「5分は新しい、過ぎたら古いページをすぐ返して裏で描き直す（7日まで）」になる。
      // s-maxage のままだと、期限が切れた次の読者が描画（0.1〜2.8 秒）を待つ（#686）。
      // ここの s-maxage は「共有キャッシュに載せてよいページ」の印で、stale-while-revalidate はブラウザが読む。
      {
        source: '/',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=86400, max-age=0' },
        ],
      },
      {
        // 記事ページと記事一覧
        source: '/blogs/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=86400, max-age=0' },
        ],
      },
      {
        source: '/categories/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=86400, max-age=0' },
        ],
      },
      {
        source: '/tags/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=86400, max-age=0' },
        ],
      },
      {
        source: '/archives/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=86400, max-age=0' },
        ],
      },
      {
        // 本文には Notion 由来の生HTMLが通るので、多層防御として CSP を強制する（#573）。
        // Report-Only で違反の報告を集め、漏れていた許可を足してから切り替えた。
        // ここに無い配信元のスクリプト・通信・iframe はブラウザが止める。
        // 外部サービスや埋め込み先を足すときは、ここにも足す。
        // 止まったものは /api/csp-report に届き、Workers Logs で [csp-report] を探すと見られる。
        // 正しい読み込みが止まったら、キー名を Content-Security-Policy-Report-Only に戻せば止まらなくなる。
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              // Next.js のインラインスクリプトと GA、「参考になった」の Turnstile。
              // コードから読む外のスクリプトは GA（googletagmanager）と Turnstile だけ。
              // static.cloudflareinsights.com は Cloudflare Web Analytics の計測スクリプトで、
              // コードには無く、Cloudflare が HTML を返すときに自動で差し込む（#770）。
              // 計測の送信先は同じドメインの /cdn-cgi/rum なので、connect-src は 'self' で足りる。
              // AdSense はコードに入っていないので googlesyndication と *.google.com を外し、
              // 本番ビルドでは使わない 'unsafe-eval' も外した（#573）。
              // 開発サーバー（next dev）は eval でコードを読むので、手元の開発中だけ許す
              `script-src 'self' 'unsafe-inline'${
                process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''
              } https://www.googletagmanager.com https://challenges.cloudflare.com https://static.cloudflareinsights.com`,
              // Tailwind とコンポーネントのインラインスタイル
              "style-src 'self' 'unsafe-inline'",
              "font-src 'self' data:",
              // 画像は https なら配信元を問わない。リンクカードは外部サイトの og:image を
              // そのまま表示するので、配信元を列挙すると載せたリンクごとに許可が漏れる。
              // 画像はスクリプトを実行しないので、広げても XSS の防御は弱まらない
              "img-src 'self' data: blob: https:",
              // GA4 は www.google.com/g/collect にも計測を送る（違反の報告で分かった。#573）。
              // google.com 全体は開けず、このパスだけを許す
              "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.google.com/g/collect https://challenges.cloudflare.com",
              // 記事内の埋め込みと、「参考になった」の Turnstile
              "frame-src https://www.youtube-nocookie.com https://codesandbox.io https://stackblitz.com https://speakerdeck.com https://www.figma.com https://www.google.com https://*.googlesyndication.com https://challenges.cloudflare.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
              // 違反の送り先（#573）。report-uri は古い形式だが Firefox などはこちらしか読まない。
              // report-to は下の Reporting-Endpoints で名前を付けた送り先を指す
              'report-uri /api/csp-report',
              'report-to csp',
            ].join('; '),
          },
          { key: 'Reporting-Endpoints', value: 'csp="/api/csp-report"' },
          // https で開いたブラウザに、以後1年は http で接続させない。
          // サブドメイン（img. や me.）には広げないので includeSubDomains / preload は付けない。
          // Cloudflare のダッシュボードで HSTS を有効にしている場合もヘッダーが重なるだけで害はない
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // クリックジャッキング対策。CSP の frame-ancestors 'none' と同じ意味。
          // frame-ancestors を読まない古いブラウザのために残している
          { key: 'X-Frame-Options', value: 'DENY' },
          // このサイトはカメラ・マイク・位置情報を使わない。埋め込み先にも使わせない
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
