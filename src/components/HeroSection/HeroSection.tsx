import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

/**
 * トップの冒頭。
 *
 * 以前は「技術と創造性が交わる場所」と「React, Next.js, TypeScript…」で、
 * 何の記事があるのかが伝わらず、実際に読まれている Claude Code・ターミナル・
 * Cloudflare・Notion の記事とも合っていなかった（#592）。
 * 人気の個人技術ブログ（overreacted.io・leerob.com など）にならい、
 * 「何について書いているか」の1行と、書いている人を最初に見せる。
 *
 * 縦幅も詰めた。以前はぼかしの装飾とボタンで、PC でも記事が出るまで約230px、
 * スマホでは約330pxあった。装飾は animate-pulse の blur で再描画も多かった。
 *
 * 文言は案。Koki さんの判断で直す前提で、ここにまとめて置いている。
 */
const COPY = {
  eyebrow: 'TECH BLOG',
  title: 'Claude Code と開発環境づくりの実践ログ',
  description:
    'Claude Code・ターミナル・Cloudflare・Notion など、実際に手を動かして試したことを、手順とハマりどころまで書いています。',
  authorRole: 'フルスタックエンジニア',
} as const;

export const HeroSection = () => {
  return (
    <div className='max-w-6xl mx-auto px-4 pt-8 pb-6 lg:pt-12 lg:pb-10'>
      <div className='space-y-4'>
        <p className='text-sm font-normal text-blue-600 dark:text-blue-400 tracking-wide'>{COPY.eyebrow}</p>

        <h1 className='title-wrap-pretty text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 dark:text-slate-100 leading-tight tracking-tight'>
          {COPY.title}
        </h1>

        <p className='text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed'>
          {COPY.description}
        </p>

        {/* 書いている人。記事末にしかなく、トップでは誰のブログか分からなかった（#593） */}
        <Link href='/about' className='group inline-flex items-center gap-3 pt-1'>
          <Image
            src='/images/meow_koki.webp'
            alt=''
            width={36}
            height={36}
            className='rounded-full object-cover'
          />
          <span className='text-sm'>
            <span className='font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors'>
              Koki
            </span>
            <span className='text-slate-500 dark:text-slate-400'> · {COPY.authorRole}</span>
          </span>
          <ArrowRight
            className='w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 group-hover:text-blue-500 transition-all'
            aria-hidden='true'
          />
          <span className='sr-only'>（プロフィールを見る）</span>
        </Link>
      </div>
    </div>
  );
};

export default HeroSection;
