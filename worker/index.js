// Worker の入口（#730）。OpenNext が作る .open-next/worker.js を包み、404 の応答だけキャッシュを短くする。
//
// next.config.js の Cache-Control（/blogs/:path* などは s-maxage=86400）は 404 の応答にも付く。
// 公開直後の記事を開くと、Worker の記事一覧のキャッシュ（最大5分）が古いので 404 になり、
// その 404 が Workers Caching に1日残っていた。404 だけ 60 秒にして、公開後すぐ見られるようにする。
//
// 静的ファイル（assets）は Worker より前に配信されるので、ここは通らない。
// .open-next/worker.js はビルドで作られる。wrangler がこのファイルごと esbuild でまとめる。
// OpenNext の Durable Object（DOQueueHandler など）は使っていないので、re-export しない。
// 使うようにしたら、ここから export し直すこと。
import handler from '../.open-next/worker.js';

const NOT_FOUND_CACHE_CONTROL = 'public, s-maxage=60, max-age=0';

export default {
  async fetch(request, env, ctx) {
    const response = await handler.fetch(request, env, ctx);
    if (response.status !== 404) return response;
    const shortened = new Response(response.body, response);
    shortened.headers.set('Cache-Control', NOT_FOUND_CACHE_CONTROL);
    return shortened;
  },
};
