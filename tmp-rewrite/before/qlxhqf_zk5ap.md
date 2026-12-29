# 【Cloudflare】お名前.comから Cloudflare Registrarにドメイン移管をする

- URL: https://kt-tech.blog/blogs/qlxhqf_zk5ap
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-08-15
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Cloudflare

## この記事でわかること

- レジストラを乗り換えた理由と、Cloudflare Registrar を選んだ決め手
- 移管に必要な前提条件（60日ルール・Whois 代行の解除・ドメインロック）
- 移管後に DNSSEC を「フル」にしないとリダイレクトループでページが見えなくなる件

## 前提

自分でドメインを取得・管理していること。Cloudflare のアカウントが必要です（無料プランで可）。

## 概要

この記事では「`お名前.com`」で登録・更新を行なっていた、このブログのドメインである `kt-tech.blog` を「Cloudflare Registrar」にドメイン移管した話についてまとめています。

## 移管理由

まず、ドメインを移管したいと思った理由ですが、いくつかあります。

- 年更新のタイミングなので何となく切り替えようと思っていた
- `お名前.com`のサービス維持調整費が無限に釣り上がっていく
- `お名前.com`からのメールが無限に届く
- `お名前.com`にてドメイン登録時によくわからないレンタルサーバーを契約させられた。
- `お名前.com`と関係を切りたい
- `お名前.com`が嫌い

## 移管先選定

移管先の選定には [ドメイン登録業者の比較記事（Zenn）](<https://zenn.dev/muchoco/articles/9039762136e15c>) を参考にさせていただきました。

主な理由は下記です。

- Cloudflare Registrar が一番安い(上乗せの手数料や調整費がなく、<strong>卸値そのまま</strong>で提供されているらしいので)
- 元々 blog の画像保存に R2 を使っていて、関連サービスを Cloudflare に統一したかった

## 移管方法

手順自体は [先人の移管記録（yotiosoft）](<https://blog.yotiosoft.com/2023/06/10/%E3%81%8A%E5%90%8D%E5%89%8D.com%E3%81%8B%E3%82%89Cloudflare-Registrar%E3%81%AB%E3%83%89%E3%83%A1%E3%82%A4%E3%83%B3%E7%A7%BB%E7%AE%A1%E3%81%97%E3%81%9F.html>) を参考にさせていただきました。詳しく書いてあるので、ここでは注意点やハマった点だけ下記に列挙しておきます。

- ネームサーバの更新には少々時間がかかる
- ドメイン移管後は DNSSEC の設定を「フル」にしておかないとリダイレクトループが発生し、なぜかページが閲覧できなくなる

> **注意**
>
> <strong>移管には前提条件があります。</strong>ドメインの登録から<strong>60日以上</strong>経っていること、前回の移管からも 60 日以上経っていること、<strong>Whois 代行を外してある</strong>こと、ドメインロックを解除してあることが必要です。どれか一つでも欠けると移管申請が通らないです。あと、移管すると<strong>有効期限が 1 年延長される</strong>（その分の料金はかかります）ので、更新直前にやるのが一番無駄がないと思います。

## おわりに

ドメイン移管は結構色々手間取りそうだなと思ったりもしていましたが、そんなこともありませんでした。

今後は Vercel にデプロイしている Next.js のプロジェクトも Cloudflare Pages へ移行したいなと思ってます。

> **メモ**
>
> <strong>後日談</strong>: このとき書いた「Cloudflare Pages へ移行したい」は、その後ちゃんとやりました。ただ道のりはまっすぐではなく、Pages → Workers → Pages と行ったり来たりしてます...笑 その経緯は [Cloudflare Workers→Pages出戻り記](<https://kt-tech.blog/blogs/cloudflare-workers-to-pages-ttfb>) に書いてます。

## 参考リンク

- [ドメイン登録業者の比較記事（Zenn）](<https://zenn.dev/muchoco/articles/9039762136e15c>)
- [先人の移管記録（yotiosoft）](<https://blog.yotiosoft.com/2023/06/10/%E3%81%8A%E5%90%8D%E5%89%8D.com%E3%81%8B%E3%82%89Cloudflare-Registrar%E3%81%AB%E3%83%89%E3%83%A1%E3%82%A4%E3%83%B3%E7%A7%BB%E7%AE%A1%E3%81%97%E3%81%9F.html>)
- [Cloudflare Registrar 公式ドキュメント](<https://developers.cloudflare.com/registrar/>)
