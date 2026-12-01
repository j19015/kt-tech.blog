// R2 にある原寸アイキャッチへ、あとから Cache-Control を付けるスクリプト（1回だけ実行すればよい）。
//
// 原寸（images/eyecatch/*.webp。記事ページのヒーローに使う）はアップロード時に
// Cache-Control を付けていなかったので、img.kt-tech.blog から Cache-Control なしで配信され、
// 再訪問のたびに取り直していた。派生版（thumb/ medium/）は最初から immutable 1年で付いている。
// 今後のアップロードは各スクリプトで付けるので、これは既存の画像のためだけに使う。
//
//   op run --env-file=.env.op -- node scripts/set-eyecatch-cache-control.mjs [--dry-run]
//
// 中身は同じキーへのコピー（メタデータだけ置き換える）なので、画像そのものは変わらない。
// Cloudflare のエッジに残っている古い応答は、キャッシュのパージか期限切れで入れ替わる。

import {
  S3Client,
  ListObjectsV2Command,
  HeadObjectCommand,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';
import { loadEnv } from './load-env.mjs';

loadEnv();

/** generate-eyecatch.mjs などの EYECATCH_CACHE_CONTROL と揃えること */
const EYECATCH_CACHE_CONTROL = 'public, max-age=2592000';

const R2_ENDPOINT = process.env.R2_ENDPOINT;
const R2_ACCESS_KEY = process.env.R2_ACCESS_KEY;
const R2_SECRET_KEY = process.env.R2_SECRET_KEY;
const BUCKET = process.env.NEXT_PUBLIC_BUCKET_NAME;

for (const [name, value] of Object.entries({ R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY, BUCKET })) {
  if (!value) {
    console.error(`${name} がありません（op run --env-file=.env.op -- で実行するか .env.local に書く）`);
    process.exit(1);
  }
}

const PREFIX = 'images/eyecatch/';
// 派生版はアップロード時に immutable 1年が付いているので触らない
const DERIVED_PREFIXES = ['thumb/', 'medium/'].map((v) => `${PREFIX}${v}`);

const dryRun = process.argv.includes('--dry-run');

const s3 = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY, secretAccessKey: R2_SECRET_KEY },
});

async function listAll(prefix) {
  const objects = [];
  let token;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token })
    );
    objects.push(...(res.Contents || []));
    token = res.NextContinuationToken;
  } while (token);
  return objects;
}

async function main() {
  const originals = (await listAll(PREFIX)).filter(
    (o) => !DERIVED_PREFIXES.some((p) => o.Key.startsWith(p)) && /\.(webp|png|jpe?g)$/i.test(o.Key)
  );
  console.log(`原寸アイキャッチ ${originals.length} 枚${dryRun ? '（--dry-run のため書き換えません）' : ''}`);

  let updated = 0;
  let skipped = 0;
  let failed = 0;
  for (const { Key } of originals) {
    try {
      const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key }));
      if (head.CacheControl === EYECATCH_CACHE_CONTROL) {
        skipped++;
        continue;
      }
      console.log(`  ${Key}: ${head.CacheControl ?? '(なし)'} → ${EYECATCH_CACHE_CONTROL}`);
      if (dryRun) continue;

      // MetadataDirective: REPLACE では指定しなかったメタデータが消えるので、
      // Content-Type と独自メタデータは元のものを渡し直す
      await s3.send(
        new CopyObjectCommand({
          Bucket: BUCKET,
          Key,
          CopySource: `${BUCKET}/${encodeURIComponent(Key).replace(/%2F/g, '/')}`,
          MetadataDirective: 'REPLACE',
          ContentType: head.ContentType,
          Metadata: head.Metadata,
          CacheControl: EYECATCH_CACHE_CONTROL,
        })
      );
      updated++;
    } catch (error) {
      failed++;
      console.error(`  ${Key}: 失敗 ${error.message}`);
    }
  }

  console.log(`更新 ${updated} / 設定済み ${skipped} / 失敗 ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
