// 調査用（#749）。マージ前に消す
export const dynamic = 'force-dynamic';
export default async function Page() {
  await Promise.resolve();
  const html = '<p>' + 'あいうえおかきくけこ'.repeat(10000) + '</p>';
  return (
    <div>
      <h1>probe bignl</h1>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
