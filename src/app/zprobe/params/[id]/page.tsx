// 調査用（#749）。マージ前に消す
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <h1>probe {id}</h1>;
}
