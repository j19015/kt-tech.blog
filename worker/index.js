// Worker の入口（#730）。OpenNext が作る .open-next/worker.js を包み、「見つかりません」の応答を
// ステータス 404・キャッシュ 60 秒にして返す。
//
// next.config.js の Cache-Control（/blogs/:path* などは s-maxage=86400）は「見つかりません」の応答にも付く。
// 公開直後の記事を開くと、Worker の記事一覧のキャッシュ（最大5分）が古いので「見つかりません」になり、
// それが Workers Caching に1日残っていた。
//
// しかも記事ページの notFound() は、loading.tsx でストリームを始めたあとに呼ばれるので、ステータスが
// 200 のままになる（PR #732 のスモークテストで確認）。ステータスからは見分けられないので、
// not-found.tsx が head に出す <meta name="kt:status" content="404"> を探して見分ける。
// head を読むまで待つだけで、本文はそのままストリームで返す。
//
// 静的ファイル（assets）は Worker より前に配信されるので、ここは通らない。
// .open-next/worker.js はビルドで作られる。wrangler がこのファイルごと esbuild でまとめる。
// OpenNext の Durable Object（DOQueueHandler など）は使っていないので、re-export しない。
// 使うようにしたら、ここから export し直すこと。
import handler from '../.open-next/worker.js';

const NOT_FOUND_CACHE_CONTROL = 'public, s-maxage=60, max-age=0';
const NOT_FOUND_MARKER = '<meta name="kt:status" content="404"';
const HEAD_END = '</head>';
// head がこれより長いことはないので、ここまで読んで見つからなければ普通のページとして返す
const MAX_SCAN_BYTES = 256 * 1024;

export default {
  async fetch(request, env, ctx) {
    const response = await handler.fetch(request, env, ctx);
    if (response.status === 404) return notFound(response.body, response);
    if (!isStreamedHtml(response)) return response;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const head = [];
    let text = '';
    let size = 0;
    let done = false;
    while (!text.includes(NOT_FOUND_MARKER) && !text.includes(HEAD_END) && size < MAX_SCAN_BYTES) {
      const chunk = await reader.read();
      if (chunk.done) {
        done = true;
        break;
      }
      head.push(chunk.value);
      size += chunk.value.byteLength;
      text += decoder.decode(chunk.value, { stream: true });
    }

    // 読んだ分を先に流し、残りは元のストリームから続けて流す
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of head) controller.enqueue(chunk);
        if (done) controller.close();
      },
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) controller.close();
        else controller.enqueue(chunk.value);
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });

    if (text.includes(NOT_FOUND_MARKER)) return notFound(body, response);
    return new Response(body, response);
  },
};

function isStreamedHtml(response) {
  if (response.status !== 200 || !response.body) return false;
  const encoding = response.headers.get('Content-Encoding');
  if (encoding && encoding !== 'identity') return false;
  return (response.headers.get('Content-Type') ?? '').includes('text/html');
}

function notFound(body, response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', NOT_FOUND_CACHE_CONTROL);
  return new Response(body, { status: 404, statusText: 'Not Found', headers });
}
