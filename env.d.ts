// Cloudflare Workers のバインディングと環境変数の型（設定は wrangler.jsonc）。
// `getCloudflareContext().env` をこの形として読む。
//
// どちらも無い環境（wrangler の準備に失敗した next dev、バインドしていないプレビュー）が
// あるので optional にしてある。
interface CloudflareEnv {
  /** 「参考になった」の件数（D1: kt-tech-blog-reactions） */
  DB?: D1Database;
  /** Turnstile のシークレット。Worker の Secret に置く */
  TURNSTILE_SECRET_KEY?: string;
  // 記事ページの置き場 PAGES（R2）と、OGP 画像用の BROWSER・IMAGES は、worker/ だけが使うので型は書かない
}

// D1 の型は @cloudflare/workers-types にあるが、入れると fetch / Response などの
// グローバルが DOM の型と二重定義になる。使う分だけここに書く。
// tsconfig が skipLibCheck なので、ここに書いていない型名を参照しても
// エラーにならず黙って any になる。足すときは必ずここに定義すること。
interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface D1PreparedStatement {
  bind(...values: (string | number | null)[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
