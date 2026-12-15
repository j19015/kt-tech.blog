// 調査用（#749）。マージ前に消す
import { ShareButtons } from '@/components/ShareButtons/ShareButtons';
import { TocRail } from '@/components/TableOfContents/TocRail';
import { RelatedPosts } from '@/components/RelatedPosts/RelatedPosts';
export const dynamic = 'force-dynamic';
export default async function Page() {
  await Promise.resolve();
  return (
    <div>
      <h1>probe clientnl</h1>
      <ShareButtons url='https://kt-tech.blog/' title='probe' />
      <TocRail><p>toc</p></TocRail>
      <RelatedPosts posts={[]} currentPostId="x" />
    </div>
  );
}
