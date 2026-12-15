// 調査用（#749）。マージ前に消す
import type { Metadata } from 'next';
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  await new Promise((r) => setTimeout(r, 50));
  return { title: `probe ${id}` };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <h1>probe meta {id}</h1>;
}
