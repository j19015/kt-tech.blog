import './globals.css';
// Noto Sans JP はリポジトリに取り込んである（public/fonts/noto-sans-jp）。
// next/font/google はビルドのたびに Google Fonts へ CSS を取りに行き、応答が途中で切れると
// URL の抽出に失敗してビルドごと落ちる。実際にデプロイが1回落ちている
// （run 31674916871 の1回目 / next/font の loader.js:122）。
// 中身・unicode-range・fallback のメトリクスは next/font が出していたものと同一で、
// 更新は node scripts/vendor-noto-sans-jp.mjs で行う。
import '../../styles/noto-sans-jp.css';
import { NOTO_SANS_JP_PRELOAD } from '@/lib/font-preload';
import { safeJsonLd } from '@/lib/jsonld';
import { AUTHOR_ID, AUTHOR_URL, authorJsonLd } from '@/lib/author';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from '@/lib/siteCopy';
import { Header } from '../../src/components/Header/Header';
import { Footer } from '../../src/components/Footer/Footer';
import GoogleAnalytics from '@/components/GoogleAnalytics/GoogleAnalytics';
import icon from './icon.png';
import { Metadata } from 'next';
import { ThemeProvider } from './providers/ThemeProvider/theme-provider';
import { ReadingProgress } from '@/components/ReadingProgress/ReadingProgress';
import { ScrollToTop } from '@/components/ScrollToTop/ScrollToTop';
import { WebVitals } from '@/components/WebVitals/WebVitals';
import { ScrollDepthTracker } from '@/components/Analytics/ScrollDepthTracker';
import { OutboundLinkTracker } from '@/components/Analytics/OutboundLinkTracker';

const siteName = SITE_NAME;
// 文言はトップのヒーローと同じもの（#592）
const description = SITE_DESCRIPTION;
const url = 'https://kt-tech.blog';
const author = 'Koki';

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: {
    default: SITE_TITLE,
    template: `%s | ${siteName}`,
  },
  description,
  keywords: ['技術ブログ', 'Web開発', 'TypeScript', 'React', 'Next.js', 'Cloudflare', 'Claude Code', 'AI', '開発環境', 'フルスタックエンジニア'],
  authors: [{ name: author, url: AUTHOR_URL }],
  creator: author,
  publisher: author,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    title: SITE_TITLE,
    description,
    url,
    siteName,
    locale: 'ja_JP',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description,
    site: '@tech_koki',
    creator: '@tech_koki',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: 'IpGviaJMSPR7SL1E-maff_nCUNmuWWBXYRTLcDHZUcw',
  },
  // RSS の自動検出用 <link> は <head> に直接書いている（#640 参照）。
  // alternates はページ側で canonical を書くと丸ごと置き換わり、RSS が消えるため。
  // 記事ページは generateMetadata で other を上書きする（thumbnail をアイキャッチにする）。
  // other は丸ごと置き換わるので、全ページに要る google-adsense-account は <head> に直接書く
  other: {
    thumbnail: `${url}${icon.src}`,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: siteName,
    url: url,
    description: description,
    // 著者はトップ・記事と同じ @id の Person にそろえる（#594）
    author: authorJsonLd(),
    publisher: { '@id': AUTHOR_ID },
    inLanguage: 'ja',
    // SearchAction は WebSite に付けるもので、トップの WebSite JSON-LD に同じものがある。
    // ここ（Blog）にも出していたため、トップでは2つ重なっていた（#594）
  };

  return (
    // next-themes は hydration 前にインラインスクリプトで <html> に class を足すため、
    // suppressHydrationWarning がないと毎回 hydration mismatch の警告が出る
    <html lang='ja' suppressHydrationWarning>
      <head>
        <GoogleAnalytics />
        {/* 日本語のサブセットは unicode-range 任せで必要な分だけ読まれる。
            最初に要る latin だけ先に取りに行かせる（next/font の subsets: ['latin'] と同じ）。
            フォントは同一オリジンでも CORS で取りに行くので crossOrigin が要る */}
        <link
          rel='preload'
          href={NOTO_SANS_JP_PRELOAD}
          as='font'
          type='font/woff2'
          crossOrigin='anonymous'
        />
        <link rel='manifest' href='/manifest.json' />
        {/* Chrome の「Tab で検索」や Firefox の検索エンジン追加で、アドレスバーからブログ内を検索できる（#631） */}
        <link rel='search' type='application/opensearchdescription+xml' title='kt-tech.blog' href='/opensearch.xml' />
        {/* RSS リーダーやブラウザ拡張がフィードを見つけるための <link>。
            metadata.alternates に書くと、canonical を持つページ（トップ・一覧・About など）で
            丸ごと置き換わって消えていた。ここに書けばどのページにも必ず出る */}
        <link rel='alternate' type='application/rss+xml' title='kt-tech.blog' href={`${url}/feed.xml`} />
        {/* 1色固定だとライトモードでもブラウザのバーが暗いままになる。
            OSの設定に合わせて出し分ける */}
        <meta name='theme-color' media='(prefers-color-scheme: light)' content='#ffffff' />
        <meta name='theme-color' media='(prefers-color-scheme: dark)' content='#0f172a' />
        <meta name='google-adsense-account' content='ca-pub-9002778711554857'></meta>
        {/* thumbnail は metadata.other から出る（記事ページはアイキャッチ）。
            ここにも favicon で手書きしていたため、thumbnail が2つ・別々の値で出ていた（#594） */}
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
        {/* 画像配信ホストは名前解決だけ先にしておく。
            preconnect は画像を必ず読むトップページだけで出す（page.tsx）。
            ここに置くと、画像を読まないページ（スマホの記事ページや About）でも接続が張られ、
            PageSpeed に「未使用の preconnect」と指摘される（#713） */}
        <link rel='dns-prefetch' href='https://img.kt-tech.blog' />
        <link rel='dns-prefetch' href='https://www.googletagmanager.com' />
        <link rel='dns-prefetch' href='https://www.google.com' />
        {/* JS無効時、スクロール連動で表示する要素が非表示のままにならないようにする */}
        <noscript>
          <style>{'.fade-in-pending{opacity:1!important;transform:none!important}'}</style>
        </noscript>
      </head>
      <body>
        <ThemeProvider
          attribute='class'
          defaultTheme='system'
          enableSystem
          disableTransitionOnChange
        >
          <a href='#main-content' className='sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-4 focus:left-4 focus:px-4 focus:py-2 focus:bg-slate-900 focus:text-white focus:rounded-lg'>
            メインコンテンツへスキップ
          </a>
          <ReadingProgress />
          <Header />
          {/* main にフェードイン（opacity 0 から）を付けない。Chrome は透明な要素を LCP に数えないので、
              HTML と一緒に届いた記事タイトルでも LCP がアニメーションのあとにずれ、スマホで 8 秒前後に
              なっていた（#735）。レイアウトは遷移で残るので、この演出は最初の読み込みでしか動いていなかった */}
          <main id='main-content'>
            {children}
          </main>
          <Footer />
          <ScrollToTop />
          <WebVitals />
          <ScrollDepthTracker />
          <OutboundLinkTracker />
        </ThemeProvider>
      </body>
    </html>
  );
}
