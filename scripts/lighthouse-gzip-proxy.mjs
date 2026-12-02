// PR Check の Lighthouse 用に、手元のプレビューの前に置く圧縮プロキシ（#668）。
//
// opennextjs-cloudflare preview（中身は wrangler dev）は、Worker が返す HTML を圧縮しない。
// 本番では Cloudflare のエッジが圧縮して返すので、そのまま測ると本番より遅い値が出る。
// 移行前の wrangler pages dev は HTML も gzip で返していたので、ここで同じ条件にそろえる。
//
// 使い方: node scripts/lighthouse-gzip-proxy.mjs <待ち受けるポート> <転送先のポート>
// 静的ファイル（JS・CSS など）はプレビュー側ですでに圧縮されているので、そのまま通す。
import http from 'node:http';
import zlib from 'node:zlib';

const listenPort = Number(process.argv[2] ?? 8789);
const upstreamPort = Number(process.argv[3] ?? 8788);
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|rss\+xml|manifest\+json))/;

http
  .createServer((req, res) => {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: upstreamPort,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: `localhost:${upstreamPort}` },
      },
      (up) => {
        const headers = { ...up.headers };
        const encoding = String(headers['content-encoding'] ?? 'identity');
        const type = String(headers['content-type'] ?? '');
        const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));

        if (
          acceptsGzip &&
          encoding === 'identity' &&
          COMPRESSIBLE.test(type) &&
          req.method !== 'HEAD'
        ) {
          delete headers['content-length'];
          headers['content-encoding'] = 'gzip';
          headers.vary = headers.vary ? `${headers.vary}, Accept-Encoding` : 'Accept-Encoding';
          res.writeHead(up.statusCode ?? 502, headers);
          up.pipe(zlib.createGzip()).pipe(res);
          return;
        }
        res.writeHead(up.statusCode ?? 502, headers);
        up.pipe(res);
      },
    );
    upstream.on('error', (err) => {
      res.writeHead(502);
      res.end(String(err));
    });
    req.pipe(upstream);
  })
  .listen(listenPort, () => {
    console.log(`gzip proxy: http://localhost:${listenPort} -> http://localhost:${upstreamPort}`);
  });
