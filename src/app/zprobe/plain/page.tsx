// 調査用（#749）。マージ前に消す
export const dynamic = 'force-dynamic';
export default async function Page() {
  await Promise.resolve();
  return <h1>probe plain</h1>;
}
