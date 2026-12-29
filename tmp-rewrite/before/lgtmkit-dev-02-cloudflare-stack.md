# 【LGTMKit 開発記 #2】Cloudflare だけで作る構成と、Openverse の 429

- URL: https://kt-tech.blog/blogs/lgtmkit-dev-02-cloudflare-stack
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-14
- 最終更新: 2026-12-15
- カテゴリ: 実装
- タグ: Cloudflare, TypeScript, GitHub

## この記事でわかること

- Cloudflare だけで完結させた構成と、Void を選んだ理由
- Images binding で写真に LGTM の文字を焼き込む方法
- Openverse が Workers からの通信を 429 で止め、Wikimedia Commons に切り替えた経緯
- Void を GitHub Actions からデプロイするときのつまずき

## 前提

Cloudflare Workers を触ったことがあると読みやすいです。

## 概要

前回は LGTMKit の全体像と、どうやって進めたかを書きました。今回からは技術の話です。

MVP（ギャラリーと Markdown のコピー）を Cloudflare だけで作って、本番に出すまでを書いていこうと思います。途中で外部 API に 429 で止められたり、新しめの SDK を CI で動かすのに手こずったりしたので、そのあたりも残しておきます。

## 対象者

対象者は下記のような方々になります。

- Cloudflare Workers・D1・R2 でアプリを作ってみたい方
- Void（VoidZero の Vite フルスタック SDK）が気になっている方
- Workers から外部 API を叩いて 429 で止められた方

## 構成

方針は「Cloudflare で完結させる」です。自分のブログ（[kt-tech.blog](<http://kt-tech.blog/>)）や別のアプリも Cloudflare で動かしているので、今回も同じ方針にそろえて、外部のホスティングや DB は足していません。

使ったものは下記のとおりです。

| 役割 | 使ったもの |
| --- | --- |
| アプリ（画面と API） | Void（Vite + Hono）を Cloudflare Workers に |
| DB | Cloudflare D1 |
| 画像の保存 | Cloudflare R2 |
| LGTM の文字入れ | Images binding の `.text()` / `.draw()` |
| 写真の取得元 | Wikimedia Commons（最初は Openverse） |
| デプロイ | GitHub Actions から `void deploy` |

図にすると下記のような感じです。サイトと Chrome 拡張からの GET は、まず Cache API に置いてある結果を返します。MCP だけは毎回 Void が答えています。

![LGTMKit の構成図。レビュアーと Chrome 拡張は Edge Cache を通って Workers 上の Void に届き、AI エージェントは /mcp で Void に直接届く。Void は Images・D1・R2・Workers AI を使い、写真は Wikimedia Commons から取る。GitHub Actions がデプロイと拡張の ZIP を作る](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-817d-a305-cc231b6fd2e1?s=fe7686d166585d18d24cc52ca803dc38)

## Void を選んだ理由

Void は、Vite の開発元の VoidZero が Cloudflare に加わったあと、2026 年 10 月に発表された SDK と CLI です。Vite のフルスタックアプリを、そのまま Workers にデプロイできます。

発表から 2 か月しか経っていないので、情報が少ないのは承知のうえでした。それでも選んだのは、下記の 3 点が今回の計画にかなり合っていたからです。

- `void/db` を使うと、開発中はローカルの DB、`void deploy` で本番の D1 を用意してくれる
- 認証に Better Auth が入っていて、ステップ 2 の GitHub ログインにそのまま使える
- API は Hono で、`routes/` にファイルを置くだけでルートになる

ちなみに R2 は Void の機能としては書かれていなかったので、Workers のバインディングで直接つないでいます。

できあがったギャラリーはこんな感じです。

![今のギャラリー](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-8141-ad18-f12d1858bc29?s=e4ee9b02fabbad947c75cf7348f58f59)

## 写真に文字を焼き込む

LGTM の文字は、ブラウザではなくサーバーで画像に焼き込んでいます。こうしておけば、どこに貼っても同じ見た目になります。

使ったのは、2026 年 9 月に Images binding に入った `.text()` と `.draw()` です。

`src/lgtm.ts（抜粋）`

```typescript
const base = images_().input(toStream(original)).transform({
  width: OUT_W, // 800
  height: OUT_H, // 500
  fit: "cover",
  gravity: "auto",
  brightness: 0.82,
});

// 文字の縁取りは Images にないので、ぼかした黒い文字を下に敷いて読みやすくする
const out = base
  .draw(images_().text(caption, { font, size, color: "rgba(0,0,0,0.55)" }).transform({ blur: 18 }))
  .draw(images_().text(caption, { font, size, color: "#ffffff" }));

const result = await out.output({ format: "image/webp", quality: 82 });
```

Images には文字の縁取りがないので、ぼかした黒い文字を下に敷いて、白い文字が写真に埋もれないようにしています。出力は 800×500 の WebP です。

Images の無料枠は月 5,000 変換です。超えても課金はされず、生成が失敗するだけなので、個人開発でも安心して使えます。

本番で最初に作った画像がこれです。

![本番で最初に作った画像](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-8172-99b6-ed0ba61da802?s=3dd80cfa8ca74503fa1a22ad0f5766ee)

写真: 「Sea-otter-morro-bay 13」Mike Baird（CC BY 2.0）。LGTMKit で切り抜き、文字を加えています。[作品の詳細](<https://lgtmkit.com/p/s7hrFK5XLP>)

### 文字は決まった中から選ぶ

画像に載せる文字は、LGTM、LGTM!、SHIP IT、APPROVED などの決まった中から選ぶ形にしました。

自由入力にすると、荒らしが好きな文字を載せた画像を、このサイトの URL で配れてしまうからです。

## 写真のライセンス

写真は、改変と再配布が許されたライセンス（CC0、パブリックドメイン、CC BY）のものだけを使っています。

- BY-SA は使いません。文字を載せた画像も同じライセンスで出す必要があって、扱いが重くなるためです。
- ND（改変禁止）や、肖像権などの注意書きが付いた写真も除いています。
- CC BY の写真は、詳細ページに作品名・作者・ライセンス・加えた変更を出しています。
- ライセンスは、画面から送られてきた値を信じません。サーバーで Commons から取り直しています。

詳細ページの下の方に、こんな感じでクレジットが出ます。

![詳細ページのクレジット](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-812f-9add-dec63df3fd39?s=5a00010e5b59ee13c4af1ba4cc302037)

## Openverse が 429 を返す

最初は、写真の検索に Openverse（CC ライセンスの画像を横断して探せる API）を使う予定でした。ところが本番にデプロイすると、写真検索だけが動きません。

```javascript
429 Too Many Requests（Cloudflare の error 1015）
```

しかも最初の 1 回目から 429 です。Claude は「匿名だと Workers の送信元 IP を共有する枠になる。API キーを登録すれば利用者ごとの枠になる」と考えて、キーの登録を勧めてきました。自分もそれを選んで、キーを登録しました。

結果はだめでした。キーを使ってトークンを取りに行くと、トークンの発行窓口まで同じ 429 を返してきます。どうも Openverse は Cloudflare Workers からの通信をまとめて止めているみたいなので、使うのをやめました。

代わりにしたのが Wikimedia Commons の API です。写真の数と質は少し落ちますが、登録なしで使えますし、ライセンスの情報も API で取れます。429 を見てから切り替えるまでは 20 分でした。

## 秘密の値は人が貼る

デプロイには Cloudflare の API トークンが要ります。Claude が使える Cloudflare のコネクタには Worker をデプロイする権限がなかったので、GitHub Actions からデプロイする形にして、トークンは GitHub の secrets に入れることにしました。

ここの分担は下記のとおりです。

1. Claude が自分の Chrome を操作して、Cloudflare の API Tokens の画面を開き、テンプレートと権限を設定して、作成ボタンの手前で止める
1. 自分が作成ボタンを押して、トークンを 1Password に保存する
1. Claude が GitHub の Secret の追加画面を開いて、名前（`CLOUDFLARE_API_TOKEN`）を入れておく
1. 自分が値を貼って登録する

Claude は秘密の値を一度も見ていませんし、チャットにも残っていません。1Password に保存するときのタイトルやメモの案まで Claude が出してくれたので、自分がやったのはボタンを押して貼り付けることだけでした。

## Void を CI で動かすときのつまずき

### void secret put が CI で失敗する

Worker の Secret は `void secret put` で入れます。CI では 2 つ問題が出ました。

1. deploy の前に流すと失敗する。Secret の送り先はデプロイの後に決まるので、手順を deploy の後ろに移しました。
1. それでも送り先が分からない。`void secret` は `.void/project.json` を読むんですが、CI ではこのファイルが作られないんですよね。なので手順の中で書き出すようにしました。

`.github/workflows/deploy.yml`

```yaml
- name: Sync secrets
  run: |
    # void secret は .void/project.json の送り先を読む。CI では作られないので書いておく
    mkdir -p .void && echo '{"platform":"cloudflare"}' > .void/project.json
    for name in HASH_SALT AUTH_GITHUB_CLIENT_ID AUTH_GITHUB_CLIENT_SECRET; do
      if [ -n "${!name}" ]; then printf '%s' "${!name}" | npx void secret put "$name"; fi
    done
```

### ローカルでは文字が載らない

ローカルの Images シミュレーターは、`text()` と `draw()` を持っていません。なので開発中は文字なしの画像で保存するようにして先に進め、文字の仕上がりは本番で確かめることにしました。

そのために、デプロイの後に本番で「写真を探す → LGTM を作る → 画像を配る」が通るかを確かめるスモークテストを足しています。作った画像はログに残しているので、文字の位置や大きさを後から目で見て確かめられます。

## まとめ

- Cloudflare だけで、画面・API・DB・画像の保存・画像の加工までそろいました。
- 外部 API は「Workers からの通信」をまとめて止めることがあります。キーを登録しても解決しないこともあるので、代わりの取得元を早めに考えておくと安心です。
- Void は新しくて情報が少ないぶん、CI での `void secret` のように手探りで解いたところがありました。

## おわりに

ここまで読んでいただきありがとうございます。

次回は、GitHub でログインした人が画像を投稿できるようにした話です。投稿された画像を Workers AI で自動チェックする仕組みについても書いていこうと思います。

---

スクリーンショットに写っている写真は、Wikimedia Commons の作品（CC0・パブリックドメイン・CC BY）です。作品名・作者・ライセンスは、LGTMKit の各画像の詳細ページに載せています。
