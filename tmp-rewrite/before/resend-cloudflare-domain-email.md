# 【設定・環境構築】Resend × Cloudflare で独自ドメインメール送信を最速セットアップ

- URL: https://kt-tech.blog/blogs/resend-cloudflare-domain-email
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-06
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Cloudflare

## この記事でわかること

- Resend でドメインを認証して、自分以外宛にメールを送れるようにするまでの手順
- 必要な DNS レコード（DKIM / SPF）と、実際に届けるために入れるべき DMARC
- Cloudflare で Proxy を切らないとメールが動かないという落とし穴
- 無料プランの制限と、403 validation_error が出たときの原因

## 前提

Resend アカウント（無料プランで可）と Cloudflare アカウント。ドメインを自分で管理できること。

> **メモ**
>
> Cloudflare でドメインを取って、Resend で認証して、独自ドメインからメールを送れるようにするまでの手順です。かかる時間は10分くらいです。

## はじめに

個人開発でメール認証機能を作ろうとすると、メール送信サービス選びとドメインの設定が必要になります。Resend は API が開発者に優しくて、Cloudflare と組み合わせると拍子抜けするくらいスムーズにセットアップできました。

ちなみに Resend は、ドメインを認証していない状態だとアカウントのメールアドレスにしか送れません。誰にでもメールを送りたいなら、独自ドメインの認証が必須です。

---

## Step 1: Resend の無料プランについて

Resend の無料プランの制限は下記です。

- 月 3,000 通まで送信可能
- 1日 100 通まで
- カスタムドメイン 1 つ

> **注意**
>
> ドメイン未認証では `onboarding@resend.dev` から<strong>アカウントに登録した自分のメールアドレス宛</strong>にしか送れません。誰にでも送るならドメイン認証が必要です。

## Step 2: Cloudflare でドメインを取得

1. Cloudflare ダッシュボード → 「ドメインの登録」
1. 希望のドメイン名を検索して購入
1. 購入完了 → DNS 管理が自動で Cloudflare に設定される

> **Tips**
>
> Cloudflare で直接取ると DNS 管理も勝手に設定されるので、ネームサーバーの移行がいらなくて楽です。既存ドメインを他社から持ってくる場合の手順は [ドメイン移管の記事](<https://kt-tech.blog/blogs/qlxhqf_zk5ap>) に書いています。

## Step 3: Resend でドメインを追加

1. Resend ダッシュボード → Domains → 「Add Domain」
1. ドメイン名を入力
1. Region を選択（日本なら Tokyo / ap-northeast-1）
1. DNS Records に設定すべきレコードが表示される

## Step 4: Cloudflare で DNS レコードを設定

Resend が表示する 3 つの DNS レコードを Cloudflare に追加します。

とはいえ、Resend側でcloudflareへの遷移ボタンが出てくるので、それを押すと下記の項目を追加する画面に直接飛べます。なので深く考えなくて大丈夫なはずです。

### DKIM（TXT レコード）

- Type: TXT / Name: resend._domainkey / Content: Resend が表示する値をコピー

### SPF（MX + TXT レコード）

- MX - Name: send / Content: feedback-smtp.ap-northeast-1.amazonses.com / Priority: 10
- TXT - Name: `send` / Content: `v=spf1 include:amazonses.com ~all`

> **注意**
>
> Cloudflare の Proxy（オレンジ雲）ではなく <strong>DNS Only（グレー雲）</strong>にしてください。メール関連はプロキシ経由だと動きません。

### DMARC（TXT レコード）

Resend の認証だけなら DKIM と SPF で通るんですが、<strong>ちゃんと届けたいなら DMARC も入れておきましょう</strong>。

- TXT - Name: `_dmarc` / Content: `v=DMARC1; p=none; rua=mailto:you@your-domain.com`

> **重要**
>
> <strong>DMARC がないと、届かない先があります。</strong>Gmail や Yahoo! は 2024 年から送信者要件を厳しくしていて、SPF / DKIM に加えて DMARC レコードも見ています。まずは `p=none`（監視だけ、拒否はしない）で入れて、レポートを見ながら `p=quarantine` → `p=reject` と厳しくしていくのが定番みたいです。いきなり `p=reject` にすると、設定ミスったときに自分のメールが全部弾かれます（怖い）。

## Step 5: 認証を確認

Resend の Domains ページで Verify をクリックします。全部のレコードが Verified になれば完了です！

Cloudflare だと DNS の反映がほぼリアルタイムなので、追加してすぐに認証が通りました。他のレジストラだと数時間かかることもあるので、この速さはかなりありがたいです。

僕の時は五分くらいで完了しました。

## Step 6: コードでメール送信

```bash
npm install resend
```

```bash
RESEND_API_KEY=re_xxxxxxxxxxxx
```

```typescript
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_EMAIL = "noreply@your-domain.com";

export async function sendEmail(to: string, subject: string, html: string) {
  const { error } = await resend.emails.send({
    from: FROM_EMAIL,
    to,
    subject,
    html,
  });

  if (error) {
    console.error("Failed to send email:", error);
    throw new Error("メールの送信に失敗しました");
  }
}
```

## Tips

> **Tips**
>
> Cloudflare + Resend は DNS の反映が速くて、セットアップがかなりスムーズです。10 分くらいで終わります。

> **Tips**
>
> Region は Tokyo (ap-northeast-1) を選ぶと、日本向けの配信レイテンシが一番小さくなります。

> **Tips**
>
> Terraform で Resend を管理しようとすると、コミュニティプロバイダが 2023 年から更新が止まっています。なので手動で設定するのがいいと思います。

> **Tips**
>
> `from` に使うアドレスは `noreply@` でも構いませんが、<strong>`reply-to`</strong><strong> には届くアドレスを入れておく</strong>と親切です。認証メールに返信してくる人は実際にいるので。

## トラブルシューティング

### 403 validation_error

「You can only send testing emails to your own email address」→ ドメインが未認証です。認証を済ませましょう。

### DNS が Verified にならない

- Cloudflare Proxy が DNS Only になっているか
- Name / Content が正しくコピーされているか

## 参考リンク

- [Resend 公式ドキュメント](<https://resend.com/docs>)
- [Cloudflare Registrar](<https://developers.cloudflare.com/registrar/>)
- [Google: メール送信者のガイドライン](<https://support.google.com/a/answer/81126?hl=ja>)
- [Next.js + Resend + NextAuth v5 でメール認証付きサインアップフローを実装（別記事）](<https://kt-tech.blog/blogs/nextjs-resend-nextauth-signup>)

## まとめ

- Resend の無料プランでも月 3,000 通送れる（ドメイン認証は必須）
- Cloudflare × Resend は DNS の反映が速くて、サクッとセットアップできる
- 認証に必要な DNS レコードは DKIM（TXT）と SPF（MX + TXT）の 3 つ。<strong>ちゃんと届けたいなら DMARC も入れる</strong>
- ドメイン取得から認証・メール送信まで 10 分くらいで終わる
