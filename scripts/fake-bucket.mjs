// worker/ のテストで使う、R2 のバケットの代わり（#787）

/** 描いた記事ページ。`edited` は元になった記事の最終編集日時 */
export const storedPage = (edited, status = 200) =>
  new Response(`<html><head><meta name="kt:edited" content="${edited}"/></head><body>${edited}</body></html>`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 's-maxage=300' },
  });

/** `initial` は { キー: customMetadata } */
export function fakeBucket(initial = {}) {
  let count = 0;
  const objects = new Map();
  const write = (key, body, customMetadata) =>
    objects.set(key, { body, etag: `e${count++}`, customMetadata, uploaded: new Date('2026-12-29T12:00:05Z') });
  for (const [key, { renderedAt, ...rest }] of Object.entries(initial)) {
    write(key, 'stored', { version: 'local', headers: '[]', ...rest, renderedAt: String(renderedAt) });
  }
  return {
    keys: () => [...objects.keys()],
    meta: (key) => objects.get(key)?.customMetadata,
    head: async (key) => objects.get(key) ?? null,
    get: async (key) => {
      const object = objects.get(key);
      return object ? { ...object, body: new Response(object.body).body } : null;
    },
    put: async (key, body, { customMetadata, onlyIf }) => {
      if (onlyIf && objects.get(key)?.etag !== onlyIf.etagMatches) return null;
      write(key, body, customMetadata);
      return objects.get(key);
    },
    delete: async (key) => void objects.delete(key),
  };
}
