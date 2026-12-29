# 【Next.js】webpack.cache.PackFileCacheStrategyのエラーの解決

- URL: https://kt-tech.blog/blogs/qdu5xy8cw
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-10-06
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Next.js

## この記事でわかること

- webpack.cache.PackFileCacheStrategy のメッセージが実はエラーではなく警告だということ
- .next を消して再起動すれば治る理由と、消しても安全な根拠
- 消しても再発するときに疑うべき別の原因

## 前提

Next.js のプロジェクトをローカルで起動できること。webpack を使うビルド構成が対象です。

## 概要

この記事では、Next.jsアプリケーションのビルド時に`webpack.cache.PackFileCacheStrategy`というエラーに遭遇したときの解決方法について書いていきます。

## エラーメッセージ

```text
<w> [webpack.cache.PackFileCacheStrategy] Caching failed for pack: Error: ENOENT: no such file or directory, stat '/Users/User名/Next_App/.next/cache/webpack/client-development/18.pack.gz'
```

## 何が起きているか

アプリケーションのビルド時に、毎回ターミナルにこのメッセージが出てきます。地味に気になるやつです。

> **ポイント**
>
> 先頭の `<w>` は <strong>warning（警告）</strong>の印です。なのでこれはビルドを止めるエラーではなくて、<strong>キャッシュの書き込みに失敗しただけ</strong>みたいです。放置してもアプリは動くんですが、キャッシュが効かない分だけ再ビルドが遅くなります。

## 解決方法

プロジェクトのルートディレクトリ直下の `.next` フォルダを削除して、アプリケーションを再起動するだけです。

```bash
rm -rf .next
npm run dev
```

> **Tips**
>
> <strong>なぜこれで直るのか</strong>: 出ているエラーが webpack の cache の読み書き失敗に関するものなので、cache しているフォルダごと消して作り直させています。`.next` は生成物なので、消してもソースには影響しないです（次の起動がちょっと遅くなるくらいです）。キャッシュだけ捨てたいなら `rm -rf .next/cache` でも大丈夫です。

> **注意**
>
> <strong>消しても再発する場合は、別の原因を疑ったほうがいいと思います。</strong>ありがちなのは、ビルド中にエディタや Git の操作で `.next` 配下が書き換わった、ディスクの空きがない、複数の `npm run dev` が同じプロジェクトで同時に走っている、みたいなケースです。

## 参考リンク

- [next.js#47394 — Caching failed for pack](<https://github.com/vercel/next.js/issues/47394>)
- [next.js discussions#35877](<https://github.com/vercel/next.js/discussions/35877>)
- [next.js#27650](<https://github.com/vercel/next.js/issues/27650>)

## おわりに

<strong>issue</strong> を見ても解決している感じがなかったので根本的な原因はわかりませんでした。

個人的には <strong>cache</strong> している <strong>webpack</strong> が怪しいなと思っているのですが、Next.jsに関する理解が甘いせいで完全に原因を探し切れていません。

もし、詳しく理解されている方がいらっしゃいましたら知見を共有いただけると幸いです。
