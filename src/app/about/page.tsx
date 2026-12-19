import { Metadata } from 'next';
import { socialMeta } from '@/lib/pageMeta';
import Link from 'next/link';
import { getList } from '../../../libs/notionCache';
import type { Blog } from '../../../libs/notion';
import { isPublic } from '@/lib/blog';
import { pickPopular } from '@/lib/popular';
import { CONTACT_FORM_URL } from '@/lib/siteCopy';

const siteUrl = process.env.SITE_URL || 'https://kt-tech.blog';

const pageTitle = 'About';
const pageDescription =
  'フロントエンドが主戦場のフルスタックエンジニア Koki のプロフィール。開発で大事にしていること、経歴、React / Next.js / TypeScript / Python / AWS などの技術スタック、資格（応用情報技術者・Registered Scrum Master・Claude Certified Developer - Foundations）。';
const pageUrl = `${siteUrl}/about`;

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  alternates: { canonical: pageUrl },
  ...socialMeta({ title: pageTitle, description: pageDescription, url: pageUrl }),
};

// 冒頭の「よく読まれている記事」を Notion の記事一覧から引く。ほかのページと同じく描画時に取る
export const dynamic = 'force-dynamic';
import { BreadcrumbNav } from '@/components/Breadcrumb/BreadcrumbNav';
import { Github } from '@/components/icons/BrandIcons';
import { safeJsonLd } from '@/lib/jsonld';
import { AUTHOR_PROFILES, AUTHOR_URL, authorJsonLd } from '@/lib/author';
import {
  SiNextdotjs, SiReact, SiTypescript, SiJavascript, SiRuby,
  SiRubyonrails, SiPostgresql, SiMysql, SiGooglecloud,
  SiTailwindcss, SiRedux, SiGit,
  SiPrisma, SiPython, SiGo, SiDocker, SiGithubactions,
  SiCircleci, SiFirebase, SiFastapi, SiReactquery, SiQiita,
  SiNodedotjs, SiTerraform, SiClaude
} from 'react-icons/si';
import { FaAws } from 'react-icons/fa';
import { VscVscode, VscAzure } from 'react-icons/vsc';
import { Globe } from 'lucide-react';
import { StickyTableOfContents } from '@/components/TableOfContents/StickyTableOfContents';
import type { TocItem } from '@/lib/toc';

// X icon component
const XIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox='0 0 24 24' fill='currentColor'>
    <path d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' />
  </svg>
);

/**
 * ページ内の節。見出し・目次・スマホ用の節リンクはすべてここから作る（#633）。
 * 並びは画面の上から順。
 */
const ABOUT_SECTIONS = [
  { id: 'blog', title: 'このブログで書いていること' },
  { id: 'intro', title: '自己紹介' },
  { id: 'values', title: '開発で大事にしていること' },
  { id: 'strengths', title: '強み' },
  { id: 'experience', title: '職務経歴' },
  { id: 'achievements', title: '実績' },
  { id: 'stack', title: '技術スタック' },
  { id: 'certifications', title: '資格' },
  { id: 'education', title: '学歴' },
  { id: 'vision', title: 'キャリアビジョン' },
  { id: 'personal', title: 'ちょっとプライベートなこと' },
] as const;

type AboutSectionId = (typeof ABOUT_SECTIONS)[number]['id'];

const ABOUT_TOC: TocItem[] = ABOUT_SECTIONS.map(({ id, title }) => ({ id, text: title, tag: 'h2' }));

/**
 * このブログの3本の柱（#592）。
 *
 * 以前の About は経歴書の形で、初めて来た人が「このブログで何が読めるか」を判断できなかった。
 * 柱はタグの多い順（Claude Code、Cloudflare、TypeScript、ターミナルなど）と、
 * 検索でよく読まれている記事から決めた。Koki さんの了承済み（2026-12-03）。
 */
const BLOG_PILLARS = [
  {
    title: 'Claude Code・AI エージェントでの開発',
    description: 'Claude Code を中心に、AI エージェントに開発を任せるための設定と使い方を書いています。',
  },
  {
    title: 'ターミナル・macOS・WSL の開発環境づくり',
    description: '毎日使う開発環境を、ターミナル、macOS、WSL で整えた記録です。',
  },
  {
    title: 'Cloudflare と Next.js での Web 開発',
    description: 'このブログを Cloudflare と Next.js で作り、動かしながら試したことを書いています。',
  },
];

/**
 * 見出しと、余った幅いっぱいに伸びる細い罫線。
 * 色を足さずに章の切れ目を作れるので、ページ全体の色数を抑えられる。
 * 目次から飛んだときのヘッダー分のずれは globals.css の scroll-padding-top が吸収する。
 */
const SectionHeading = ({ id }: { id: AboutSectionId }) => (
  <h2
    id={id}
    className='mb-8 flex items-center gap-4 text-sm font-bold uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400'
  >
    {ABOUT_SECTIONS.find((section) => section.id === id)?.title}
    <span aria-hidden className='h-px flex-1 bg-slate-200 dark:bg-slate-700' />
  </h2>
);

/** 冒頭に出す人気記事。取れなかったときは節ごと出さず、About の残りはそのまま出す */
const loadPopular = async (): Promise<Blog[]> => {
  try {
    const { contents } = await getList();
    return pickPopular((contents ?? []).filter(isPublic)).slice(0, 3);
  } catch {
    return [];
  }
};

export default async function About() {
  const popular = await loadPopular();

  // color を持たないものは本文色を継承する。ブランド色が黒に近い（Next.js, CircleCI）と
  // ダークモードで背景に溶けるため、そこだけテーマ追従に逃がしている。
  const techIcons: { [key: string]: { icon: React.ReactNode; color?: string } } = {
    'TypeScript': { icon: <SiTypescript />, color: '#3178C6' },
    'JavaScript': { icon: <SiJavascript />, color: '#F7DF1E' },
    'Python': { icon: <SiPython />, color: '#3776AB' },
    'Go': { icon: <SiGo />, color: '#00ADD8' },
    'Ruby': { icon: <SiRuby />, color: '#CC342D' },
    'React': { icon: <SiReact />, color: '#61DAFB' },
    'Next.js': { icon: <SiNextdotjs /> },
    'Rails': { icon: <SiRubyonrails />, color: '#CC0000' },
    'FastAPI': { icon: <SiFastapi />, color: '#009688' },
    'Node.js': { icon: <SiNodedotjs />, color: '#5FA04E' },
    'Tailwind CSS': { icon: <SiTailwindcss />, color: '#06B6D4' },
    'Prisma': { icon: <SiPrisma />, color: '#2D3748' },
    'PostgreSQL': { icon: <SiPostgresql />, color: '#4169E1' },
    'MySQL': { icon: <SiMysql />, color: '#4479A1' },
    'AWS': { icon: <FaAws />, color: '#FF9900' },
    'GCP': { icon: <SiGooglecloud />, color: '#4285F4' },
    'Azure': { icon: <VscAzure />, color: '#0078D4' },
    'Firebase': { icon: <SiFirebase />, color: '#FFCA28' },
    'Docker': { icon: <SiDocker />, color: '#2496ED' },
    'Terraform': { icon: <SiTerraform />, color: '#844FBA' },
    'Claude Code': { icon: <SiClaude />, color: '#D97757' },
    'GitHub Actions': { icon: <SiGithubactions />, color: '#2088FF' },
    'CircleCI': { icon: <SiCircleci /> },
    'Redux': { icon: <SiRedux />, color: '#764ABC' },
    'TanStack Query': { icon: <SiReactquery />, color: '#FF4154' },
    'Git': { icon: <SiGit />, color: '#F05032' },
    'VS Code': { icon: <VscVscode />, color: '#007ACC' },
  };

  // 25個をフラットに並べると探せないので、役割ごとに畳む。
  const techGroups = [
    { label: '言語', items: ['TypeScript', 'JavaScript', 'Python', 'Go', 'Ruby'] },
    { label: 'フロントエンド', items: ['React', 'Next.js', 'Tailwind CSS', 'Redux', 'Zustand', 'TanStack Query'] },
    { label: 'バックエンド', items: ['FastAPI', 'Node.js', 'Rails', 'Prisma', 'PostgreSQL', 'MySQL'] },
    { label: 'インフラ / CI', items: ['AWS', 'Azure', 'GCP', 'Terraform', 'Firebase', 'Docker', 'GitHub Actions', 'CircleCI'] },
    { label: 'AI', items: ['LLM', 'RAG', 'Claude Code'] },
    { label: 'ツール', items: ['Git', 'VS Code'] },
  ];

  // 顧客のプロダクト名・利用規模は書かない。自分が使った技術と担った役割だけを残す。
  const experience = [
    {
      company: 'アジャイル開発企業',
      period: '2026.07 - 現在',
      type: '正社員',
      role: 'フルスタックエンジニア',
      description: '製造業向けのプロダクト開発。モノレポや CI の立ち上げを進めながら、10人ほどの開発プロジェクトでテックリードを担当。フロントエンドからバックエンド、クラウドインフラまで横断して関わる。',
      tech: ['React', 'Next.js', 'TypeScript', 'AWS'],
      current: true
    },
    {
      company: 'SaaS 企業',
      period: '2023.04 - 2026.06',
      type: '正社員',
      role: 'フルスタックエンジニア',
      description: '大規模な動画・ライブ配信プラットフォームの開発。QA から入り、バックエンド、フロントエンドと順に担当。React での視聴画面実装と、AWS CDK によるサーバーレスアーキテクチャの設計・実装を担った。',
      tech: ['React', 'TypeScript', 'AWS CDK', 'Lambda', 'Firebase'],
      current: false
    },
    {
      company: 'AI 系企業',
      period: '2025.12 - 現在',
      type: '業務委託',
      role: 'フルスタックエンジニア',
      description: 'LLM・RAG を用いた社内向け検索ツールの設計・実装。要件定義から運用まで担当。',
      tech: ['Next.js', 'FastAPI', 'Python', 'AWS'],
      current: true
    },
    {
      company: 'AI 系スタートアップ',
      period: '2025.01 - 現在',
      type: '業務委託',
      role: 'フルスタックエンジニア',
      description: 'Azure OpenAI を活用した Web アプリケーションの開発。フロントエンドから Azure Functions まで一貫して担当。',
      tech: ['Next.js', 'TypeScript', 'Azure OpenAI', 'Azure Functions'],
      current: true
    },
    {
      company: 'IT 企業',
      period: '2024.04 - 2025.11',
      type: '業務委託',
      role: 'フルスタックエンジニア',
      description: 'Web アプリケーションの開発。技術選定からインフラ構築まで一貫して担当し、リプレイスから運用まで伴走。',
      tech: ['Next.js', 'TypeScript', 'Prisma', 'AWS'],
      current: false
    },
    {
      company: '個人事業主',
      period: '2024.01 - 2024.09',
      type: '業務委託',
      role: '受託開発',
      description: '業務管理 Web アプリケーションの受託開発。要件定義から運用まで全工程を単独で完遂。',
      tech: ['Next.js', 'Node.js', 'PostgreSQL'],
      current: false
    },
    {
      company: 'プログラミングスクール',
      period: '2021.11 - 2025.07',
      type: '業務委託',
      role: 'テックメンター',
      description: 'プログラミング学習者への技術サポート・コードレビュー。3年8ヶ月にわたりエンジニア育成に貢献。',
      tech: ['Ruby on Rails', 'AWS'],
      current: false
    }
  ];

  const employmentTypes = ['正社員', '業務委託'] as const;

  // 本人の自己紹介（社内向け）から、公開ページに合う部分だけを持ってきている（#626）
  const values = [
    {
      title: '越境する',
      description: '考え方はプロダクトエンジニアに近いです。エンジニアの仕事はコードを書くことだけではないと思っていて、「何を作るか」から一緒に考えたいタイプです。PO との合意形成や、ステークホルダーを巻き込んだ会議も積極的に行います。より良いプロダクトを作るには、できるだけ周りを巻き込むことが大事だと思っています。'
    },
    {
      title: 'いいプロダクトは、いいチームから生まれる',
      description: '一人で頑張るより、チームが気持ちよく回っている方がいいものができます。話しかけやすい空気を作ったり、みんなが迷わず開発できる環境を整えたりは積極的にやっています。そして雑談が大好きです。'
    },
    {
      title: '小さく作って、素早く展開する',
      description: '作り込んでから見せるより、途中でも早めに出して意見をもらう方が、ズレに早く気づけます。スクラムでの開発にずっと関わっていて、Registered Scrum Master の認定も取りました。'
    },
    {
      title: '最初から完璧は目指さない',
      description: 'まず動くものを出して、使われ方を見ながら直していく方が、結果的に品質は上がると思っています。最初はいい顔をされなくてもいい。課題がしっかり見えているということなので。なんとなく良さそうで進んでいくのは悪手だと考えています。新しい機能も、Beta で出してから GA にするように段階的に出すことが多いです。'
    }
  ];

  const practices = [
    'ルールはドキュメントに書くだけだとだんだん守られなくなるので、Lint や CI に入れて機械にチェックしてもらう',
    'PR はなるべく小さく。UI が変わるときは before / after のスクリーンショットを貼り、レビューする側の負担を少しでも減らす',
    '技術やモデルを選ぶときは、いくつか試して比べてから決める',
    '同じ作業を何回もやるのが苦手なので、気づいたらスクリプトや Claude Code のスキルにしている'
  ];

  const workingStyle = [
    '決まったことは、チャットで流れて消えないように、どこかに書いて残す',
    '分からないことは早めに聞く。そのうえで、自分でも納得いくまで調べる',
    'レビューでの指摘は大歓迎です'
  ];

  const certifications = ['応用情報技術者', 'Registered Scrum Master', 'Claude Certified Developer - Foundations'];

  const strengths = [
    {
      title: 'BE/FEを横断したフルスタック開発力',
      description: 'バックエンドからキャリアをスタートし、現在はフロントエンドをメインにBE/FEを横断した開発を行っています。技術選定・設計から実装・運用まで一貫して担当できることが強みです。'
    },
    {
      title: '圧倒的な稼働量と吸収力',
      description: '本業をこなしながら複数の業務委託案件を並行して担当。不明点があれば納得できるまで徹底的に調査・学習を行い、短期間で複数の技術スタックを習得してきました。'
    },
    {
      title: '0→1のプロダクト開発経験',
      description: 'クライアントへのヒアリングから要件定義、技術選定、設計、実装、運用まで全工程を単独で担当した経験があります。プロダクトの立ち上げフェーズに強みがあります。'
    }
  ];

  const education = [
    {
      school: '情報系専門学校',
      period: '2019.04 - 2023.03',
      description: 'システム開発やIoTについて学習。VR × メタバースの授業プラットフォームを卒業研究として開発。'
    },
    {
      school: '通信制大学（理工学部）',
      period: '2019.04 - 2023.03',
      description: '上記の専門学校と併修し、大卒資格を取得。'
    }
  ];

  const achievements = [
    'ハッカソン準優勝（6チーム中2位）',
    'ハッカソン4位入賞（約120名中）',
    '技術ブログ運営・技術記事執筆',
    '個人開発から業務委託案件への発展',
    '大企業向けの生成AIプロダクト（RAG・マルチエージェント）を約300人のユーザーに導入',
    'レビュー作業の自動化で、工数を約6割削減',
    '軽量モデルを検証して切り替え、AI のコストを1/10以下に',
    '知り合い3人で、AI キャラクターと日記を作るアプリ「anoni」を運営'
  ];

  const personal = [
    {
      title: '猫と遊ぶ',
      description: '猫を2匹飼っています。毎日遊んでいるというより、遊ばれています。'
    },
    {
      title: '散歩',
      description: '夜に5kmくらい歩くのが日課です。ただ帰りにスタバやマックに寄るので、プラマイでいうとたぶんマイナスです。'
    }
  ];

  const wishes = [
    'Timee などで、やったことのない仕事をやってみたい。結婚式場（感動しそう）、交差点の交通誘導、カフェ（イケメンになってカフェで働きたい。来世に期待）',
    '海外旅行にも行きたいけれど、猫がいるのでなかなか。預けられるくらい慣れてきたら行きたい'
  ];

  const socialLinkClass =
    'inline-flex min-h-[44px] items-center gap-2 border-b border-slate-300 px-1 text-sm text-slate-600 transition-colors hover:border-slate-900 hover:text-slate-900 dark:border-slate-600 dark:text-slate-300 dark:hover:border-slate-100 dark:hover:text-slate-100';

  // 記事・トップの JSON-LD は著者を AUTHOR_ID（/about#person）で指している。
  // その実体をこのページに置き、プロフィールページであることも示す（#594）
  const profileJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: AUTHOR_URL,
    mainEntity: authorJsonLd(),
  };

  return (
    <>
      <script type='application/ld+json' dangerouslySetInnerHTML={{ __html: safeJsonLd(profileJsonLd) }} />
      <BreadcrumbNav items={[{ label: 'About', current: true }]} />

      {/* ヘッダー・フッター・記事ページと同じ max-w-6xl。ここだけ幅が違うと左端がずれる */}
      <div className='mx-auto max-w-6xl px-4'>
        {/* ヒーロー。情報を詰めず、名前と一行だけ置く。
            上の余白はパンくずがあるので控えめにし、スマホの1画面目に本文の入口まで入れる（#632） */}
        <header className='pb-16 pt-8 sm:pb-24 sm:pt-12'>
          <img
            src='/images/meow_koki.webp'
            alt='Koki'
            className='mb-8 h-24 w-24 rounded-full object-cover'
          />
          <h1 className='font-serif text-5xl font-normal tracking-tight text-slate-900 dark:text-slate-100 sm:text-6xl'>
            Koki
          </h1>
          <p className='mt-4 max-w-xl text-lg leading-relaxed text-slate-600 dark:text-slate-300'>
            {/* JSX で改行すると文の間に半角スペースが入るので、1つの文字列にする */}
            {'フロントエンドが主戦場のフルスタックエンジニアです。コードを書くのと同じくらい、チームの開発がスムーズに回る仕組みを作るのが好きです。静岡からフルリモートで働いています。'}
          </p>
          <div className='mt-8 flex flex-wrap items-center gap-6'>
            <Link href={AUTHOR_PROFILES.github} target='_blank' rel='noopener noreferrer' className={socialLinkClass}>
              <Github className='h-4 w-4' />
              GitHub
            </Link>
            <Link href={AUTHOR_PROFILES.x} target='_blank' rel='noopener noreferrer' className={socialLinkClass}>
              <XIcon className='h-4 w-4' />
              X
            </Link>
            <Link href={AUTHOR_PROFILES.qiita} target='_blank' rel='noopener noreferrer' className={socialLinkClass}>
              <SiQiita className='h-4 w-4' />
              Qiita
            </Link>
            {/* 経歴と作ったものの詳しい版。About から1回でたどれるようにする（#763） */}
            <Link href={AUTHOR_PROFILES.portfolio} target='_blank' rel='noopener noreferrer' className={socialLinkClass}>
              <Globe aria-hidden className='h-4 w-4' />
              ポートフォリオ
            </Link>
          </div>
        </header>

        {/* スマホ・タブレット用の節リンク。PC では右カラムの目次が同じ役割を持つ */}
        <nav aria-label='このページの目次' className='-mt-6 mb-16 sm:-mt-10 lg:hidden'>
          <ul className='flex flex-wrap gap-x-5 border-y border-slate-200 py-2 dark:border-slate-700'>
            {ABOUT_SECTIONS.map(({ id, title }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className='inline-flex min-h-[44px] items-center text-sm text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className='lg:flex lg:items-start lg:gap-16'>
          <div className='min-w-0 flex-1'>
            {/* このブログで書いていること（#592） */}
            <section className='mb-20'>
              <SectionHeading id='blog' />
              <p className='mb-8 text-[17px] leading-[1.9] text-slate-700 dark:text-slate-300'>
                このブログには、実際に手を動かして試したことを、手順とハマりどころまで書いています。柱は3つです。
              </p>
              <ol className='space-y-6'>
                {BLOG_PILLARS.map((pillar, i) => (
                  <li key={pillar.title} className='flex gap-4'>
                    <span
                      aria-hidden
                      className='w-6 shrink-0 font-mono text-sm tabular-nums leading-[1.9] text-slate-500 dark:text-slate-400'
                    >
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <h3 className='text-lg font-bold text-slate-900 dark:text-slate-100'>{pillar.title}</h3>
                      <p className='mt-1 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                        {pillar.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {popular.length > 0 && (
                <>
                  <h3 className='mb-4 mt-12 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400'>
                    よく読まれている記事
                  </h3>
                  <ul className='space-y-3'>
                    {popular.map((post) => (
                      <li key={post.id}>
                        <Link
                          href={`/blogs/${post.id}`}
                          className='group flex gap-4 text-[17px] leading-[1.9] text-slate-700 dark:text-slate-300'
                        >
                          <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                          <span className='border-b border-transparent transition-colors group-hover:border-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100'>
                            {post.title}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            {/* Introduction */}
            <section className='mb-20'>
              <SectionHeading id='intro' />
              <div className='space-y-5 text-[17px] leading-[1.9] text-slate-700 dark:text-slate-300'>
                <p>
                  バックエンドからキャリアをスタートし、現在はReact / Next.js / TypeScriptを中心としたフロントエンド開発から、Python / Node.jsのバックエンド、AWS / Azureのクラウド構築まで一貫して担当しています。
                </p>
                <p>
                  正社員としてプロダクト開発に携わりながら、複数企業で業務委託エンジニアとしても活動。大規模なライブ配信基盤の開発を経て、現在はアジャイル開発企業に所属しています。LLM・RAGを活用したAIツール、Webアプリケーションの立ち上げなど、技術選定から運用まで一貫して経験しています。
                </p>
                <p>
                  短期間で複数の技術スタックを習得し、フロントエンド・バックエンド・インフラを横断した開発経験を積んできました。最近は LLM・RAG を使った生成AIプロダクトの開発や、Claude Code を使った開発の効率化にも取り組んでいます。
                </p>
              </div>
            </section>

            {/* Values */}
            <section className='mb-20'>
              <SectionHeading id='values' />
              <div className='space-y-10'>
                {values.map((value) => (
                  <div key={value.title}>
                    <h3 className='text-lg font-bold text-slate-900 dark:text-slate-100'>{value.title}</h3>
                    <p className='mt-2 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                      {value.description}
                    </p>
                  </div>
                ))}
              </div>

              <h3 className='mb-4 mt-12 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400'>
                もう少し具体的にいうと
              </h3>
              <ul className='space-y-4'>
                {practices.map((practice) => (
                  <li
                    key={practice}
                    className='flex gap-4 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'
                  >
                    <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                    {practice}
                  </li>
                ))}
              </ul>

              <h3 className='mb-4 mt-12 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400'>
                一緒に働くうえで
              </h3>
              <ul className='space-y-4'>
                {workingStyle.map((item) => (
                  <li
                    key={item}
                    className='flex gap-4 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'
                  >
                    <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            {/* Strengths */}
            <section className='mb-20'>
              <SectionHeading id='strengths' />
              <div className='space-y-10'>
                {strengths.map((strength, index) => (
                  <div key={strength.title} className='flex gap-5'>
                    <span
                      aria-hidden
                      className='w-8 shrink-0 pt-1 font-serif text-2xl leading-none tabular-nums text-slate-300 dark:text-slate-600'
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <h3 className='text-lg font-bold text-slate-900 dark:text-slate-100'>
                        {strength.title}
                      </h3>
                      <p className='mt-2 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                        {strength.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Experience */}
            <section className='mb-20'>
              <SectionHeading id='experience' />

              {/* 正社員と業務委託が時系列で混ざると前後して見えるので、雇用形態で分ける */}
              {employmentTypes.map((type) => (
                <div key={type} className='mb-12 last:mb-0'>
                  <h3 className='mb-6 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400'>
                    {type}
                  </h3>
                  <div className='space-y-10'>
                    {experience
                      .filter((job) => job.type === type)
                      .map((job) => (
                        <article key={job.company + job.period} className='sm:flex sm:gap-8'>
                          <div className='mb-2 flex items-center gap-2 sm:mb-0 sm:w-36 sm:shrink-0 sm:flex-col sm:items-start sm:gap-1 sm:pt-1'>
                            <span className='font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400'>
                              {job.period}
                            </span>
                            {job.current && (
                              <span className='inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400'>
                                <span aria-hidden className='h-1.5 w-1.5 rounded-full bg-emerald-500' />
                                現在
                              </span>
                            )}
                          </div>
                          <div className='min-w-0'>
                            <h4 className='text-lg font-bold text-slate-900 dark:text-slate-100'>
                              {job.company}
                            </h4>
                            <p className='mt-0.5 text-sm text-slate-500 dark:text-slate-400'>{job.role}</p>
                            <p className='mt-3 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                              {job.description}
                            </p>
                            <div className='mt-3 flex flex-wrap gap-x-4 gap-y-1'>
                              {job.tech.map((tech) => (
                                <span
                                  key={tech}
                                  className='font-mono text-xs text-slate-500 dark:text-slate-400'
                                >
                                  {tech}
                                </span>
                              ))}
                            </div>
                          </div>
                        </article>
                      ))}
                  </div>
                </div>
              ))}
            </section>

            {/* Achievements。経歴の裏付けなので職務経歴の直後に置く（#634） */}
            <section className='mb-20'>
              <SectionHeading id='achievements' />

              <ul className='space-y-4'>
                {achievements.map((achievement) => (
                  <li
                    key={achievement}
                    className='flex gap-4 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'
                  >
                    <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                    {achievement}
                  </li>
                ))}
              </ul>
            </section>

            {/* Tech Stack */}
            <section className='mb-20'>
              <SectionHeading id='stack' />

              <div className='space-y-8'>
                {techGroups.map((group) => (
                  <div key={group.label} className='sm:flex sm:gap-8'>
                    <h3 className='mb-3 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400 sm:mb-0 sm:w-36 sm:shrink-0 sm:pt-2'>
                      {group.label}
                    </h3>
                    <div className='flex flex-wrap gap-2'>
                      {group.items.map((tech) => {
                        const techInfo = techIcons[tech];
                        return (
                          <div
                            key={tech}
                            className='flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 transition-colors hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                          >
                            {/* アイコンのない技術は頭文字の丸で埋めて、行の高さと左端を揃える */}
                            {techInfo ? (
                              <span
                                style={techInfo.color ? { color: techInfo.color } : undefined}
                                className='text-base text-slate-800 dark:text-slate-100'
                              >
                                {techInfo.icon}
                              </span>
                            ) : (
                              <span
                                aria-hidden
                                className='flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                              >
                                {tech.charAt(0)}
                              </span>
                            )}
                            <span className='text-sm text-slate-700 dark:text-slate-300'>{tech}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Certifications */}
            <section className='mb-20'>
              <SectionHeading id='certifications' />
              <ul className='space-y-4'>
                {certifications.map((cert) => (
                  <li
                    key={cert}
                    className='flex gap-4 text-[17px] leading-[1.9] text-slate-700 dark:text-slate-300'
                  >
                    <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                    {cert}
                  </li>
                ))}
              </ul>
            </section>

            {/* Education */}
            <section className='mb-20'>
              <SectionHeading id='education' />

              <div className='space-y-8'>
                {education.map((edu) => (
                  <div key={edu.school} className='sm:flex sm:gap-8'>
                    <span className='mb-1 block font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 sm:mb-0 sm:w-36 sm:shrink-0 sm:pt-1.5'>
                      {edu.period}
                    </span>
                    <div>
                      <h3 className='text-lg font-bold text-slate-900 dark:text-slate-100'>{edu.school}</h3>
                      <p className='mt-2 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                        {edu.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Career Vision */}
            <section className='mb-20'>
              <SectionHeading id='vision' />
              <p className='text-[17px] leading-[1.9] text-slate-600 dark:text-slate-300'>
                BE/FEを横断できるフルスタックエンジニアとして技術力を磨きつつ、将来的にはテックリードやプロダクトマネージャーとして、チームを技術面からリードできる存在を目指しています。
              </p>
            </section>

            {/* Personal */}
            <section className='mb-20'>
              <SectionHeading id='personal' />
              <div className='space-y-8'>
                {personal.map((item) => (
                  <div key={item.title}>
                    <h3 className='text-lg font-bold text-slate-900 dark:text-slate-100'>{item.title}</h3>
                    <p className='mt-2 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'>
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>

              <h3 className='mb-4 mt-12 text-xs font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400'>
                やってみたいこと
              </h3>
              <ul className='space-y-4'>
                {wishes.map((wish) => (
                  <li
                    key={wish}
                    className='flex gap-4 text-[17px] leading-[1.9] text-slate-600 dark:text-slate-400'
                  >
                    <span aria-hidden className='mt-[0.9rem] h-px w-5 shrink-0 bg-slate-300 dark:bg-slate-600' />
                    {wish}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* 目次と連絡先。lg 以上では追従させ、読んでいる間ずっと視界に残す。
              目次は記事ページと同じ部品を使い、現在地の出し方を揃える（#633） */}
          <aside className='mb-20 lg:sticky lg:top-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:w-60 lg:shrink-0 lg:overflow-y-auto'>
            <div className='mb-10 hidden lg:block'>
              <StickyTableOfContents toc={ABOUT_TOC} />
            </div>
            <div className='border-t border-slate-200 pt-6 dark:border-slate-700 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0'>
              <h2 className='font-serif text-xl text-slate-900 dark:text-slate-100'>お仕事のご相談</h2>
              <p className='mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400'>
                業務委託でのご相談をお受けしています。フルリモートで対応します。
              </p>
              {CONTACT_FORM_URL && (
                <Link
                  href={CONTACT_FORM_URL}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='group mt-5 flex min-h-[44px] items-center gap-2 text-[15px] font-normal text-slate-900 dark:text-slate-100'
                >
                  <span className='border-b border-slate-900 pb-0.5 transition-colors group-hover:border-transparent dark:border-slate-100'>
                    フォームから相談する
                  </span>
                  <span aria-hidden className='transition-transform group-hover:translate-x-1'>
                    →
                  </span>
                </Link>
              )}
              <Link
                href='https://x.com/tech_koki'
                target='_blank'
                rel='noopener noreferrer'
                className='group mt-5 inline-flex min-h-[44px] items-center gap-2 text-[15px] font-normal text-slate-900 dark:text-slate-100'
              >
                <XIcon className='h-4 w-4' />
                <span className='border-b border-slate-900 pb-0.5 transition-colors group-hover:border-transparent dark:border-slate-100'>
                  X から連絡する
                </span>
                <span aria-hidden className='transition-transform group-hover:translate-x-1'>
                  →
                </span>
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
