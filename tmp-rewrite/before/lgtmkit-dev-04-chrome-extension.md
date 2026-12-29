# 【LGTMKit 開発記 #4】GitHub のコメント欄に LGTM ボタンを出す Chrome 拡張

- URL: https://kt-tech.blog/blogs/lgtmkit-dev-04-chrome-extension
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-14
- 最終更新: 2026-12-15
- カテゴリ: 実装
- タグ: Chrome, GitHub

## この記事でわかること

- 権限を増やさずに、GitHub のコメント欄やほかのサイトに画像を貼る方法
- React で作られた入力欄に、拡張から文字を入れる方法
- 初回は人が、2 回目からは GitHub Actions が鍵なしでストアに提出する仕組み
- 「すごく適当」と言ったアイコンを作り直すまで

## 前提

Chrome 拡張（Manifest V3）を作ったことがあると読みやすいです。

## 概要

前回までで、サイトで LGTM 画像を選んで Markdown をコピーできるようになりました。ただ、PR をレビューしている最中に、別のタブでサイトを開いてコピーして戻ってくるのは割と面倒です。

なので今回は、計画のステップ 3 として作った、GitHub の画面から直接貼れる Chrome 拡張について書いていこうと思います。ストアへの提出を GitHub Actions に任せる仕組みと、アイコンを作り直した話も書きます。

## 対象者

対象者は下記のような方々になります。

- Chrome 拡張（Manifest V3）を作ってストアに出したい方
- 権限をなるべく増やさずに拡張を作りたい方
- GitHub Actions から Chrome ウェブストアに自動で提出したい方

## できたもの

Claude への依頼は「拡張の入れ方も含めて開発者体験が良くなるように。右クリックで使えるとか」でした。既存の LGTM サイトや拡張も調べてもらって（ボタン 1 つでおまかせで貼る、ポップアップで選ぶ、など）、それを土台にしています。

できあがった貼り方は下記の 3 つです。

- GitHub のコメント欄にカーソルを置くと、右下にボタンが浮かびます。「LGTM」でおまかせの 1 枚、「▾」で選ぶ画面が開きます。
- 右クリックの「LGTM」から、おまかせで貼るか、お気に入りや最近使った画像を選べます。これは GitHub 以外のサイトでも使えます。
- ショートカット（Alt+Shift+L）で、おまかせの 1 枚を貼ります。

実際に GitHub のコメント欄で押すとこんな感じです。

![GitHub のコメント欄の LGTM ボタンで Markdown が入る](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-816e-b0fb-ff5977513e1f?s=7a77351a885466b0c3969cc2ec169af1)

プレビューにするとちゃんと画像が出ます。

![コメントのプレビューに LGTM の画像が出る](https://kt-tech.blog/api/notion-image/437a0ffb-73d1-81e4-8ba5-dd46d1fd66a2?s=d96da259020d0532547ff4289a6330ae)

## 作るときに決めたこと

### モノレポに置いて、ビルドしない

拡張は、サイトと同じリポジトリの `extension/` に置きました。拡張はサイトの API（`/api/images`）を使うので、API の形と拡張が同じ PR で変わってくれた方が追いやすいからです。

コードは数百行なので、バンドラーは入れずに ES Modules のまま読み込んでいます。ストアに上げる ZIP も、フォルダをそのまま固めるだけで済みます。

### 権限を最小にする

ここはかなり気にしたところです。

`<all_urls>` を求めると、入れるときに「すべてのサイトのデータの読み取りと変更」と出てしまいます。開発者ほど、これを見たら入れるのをためらうと思うんですよね。

そこで、GitHub 以外のサイトには `activeTab` と `scripting.executeScript` で入ることにしました。右クリックかショートカットを押した操作が、そのタブへの一時的な許可になる仕組みです。

`extension/manifest.json（抜粋）`

```json
"permissions": ["contextMenus", "storage", "activeTab", "scripting"]
```

### ボタンは GitHub の要素に差し込まない

GitHub の画面は React で作られていて、ツールバーの作りがよく変わります。ツールバーに差し込む形にすると、GitHub 側の変更ですぐ動かなくなってしまいます。

そこで、カーソルのある入力欄の位置を読んで、右下に重ねて浮かべることにしました。ボタンは closed の Shadow DOM に入れて、GitHub の CSS と混ざらないようにしています。

### 文字は execCommand("insertText") で入れる

入力欄の `value` を直接書き換えると、React が変更に気づかなくて、送信するときに消えてしまいます。

`document.execCommand("insertText")` なら普通の入力として伝わりますし、Ctrl+Z で元に戻すこともできます。非推奨の API ではあるんですが、Chrome では今も入力イベントと Undo の履歴がちゃんと残るので、これを使っています。

### サイトと拡張は data 属性 1 つでつなぐ

拡張を入れると、content script が [lgtmkit.com](<http://lgtmkit.com/>) の `<html>` に `data-lgtm-extension` を付けます。サイトの `/extension` のページはこれを見て、表示を「入っています」に変えます。

サイトと拡張の連携は、正直これだけで足りました。

![入れた直後に開くページ](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-81f7-aced-ca838f5d8fa7?s=9d485055d3b0c6f39b247572da24f5f0)

## 動作の確認

拡張の動作確認には Playwright を使いました。Chromium に `--load-extension` で拡張を読み込んで、GitHub の画面は `context.route` で偽のページに差し替えています。

ここでつまずいたのが `activeTab` です。この権限は、人が右クリックかショートカットを押したときにだけ許されます。なので Playwright から service worker の関数を直接呼ぶと、`Cannot access contents of the page` で止まってしまいました。テスト用のコピーにだけ `host_permissions` を足して確かめています。

## ストアに出す

### 初回の提出は人がやる

Chrome ウェブストアへの登録料 5 米ドルは自分が払って、初回の提出も自分でやりました。というのも、ここは Claude が操作できなかったんですよね。

- Claude in Chrome は、ストアのページを操作できません（`The extensions gallery cannot be scripted.`）。
- Chrome Web Store API では、新しいアイテムを作れません。ストアの説明やプライバシーの欄も、ダッシュボードでしか埋められません。

その代わり、Claude が掲載文、権限の理由、プライバシーの欄をコードブロックで用意してくれたので、自分はコピーして貼るだけでした。スクリーンショット（1280×800）と ZIP も、Mac のデスクトップのフォルダにまとめて置いてくれていました。

### 2 回目からは GitHub Actions が提出する

2 回目からは、`manifest.json` の version を上げて main に入れるだけで、GitHub Actions がストアに提出してくれます。

提出にはサービス アカウントを使います。鍵（JSON）を GitHub の secrets に置く方法もあるんですが、漏れると誰でも拡張を差し替えられてしまいます。なので Workload Identity 連携を選びました。

Actions は実行のたびに GitHub の OIDC トークンを Google Cloud に見せて、1 時間だけ使えるトークンをもらいます。このリポジトリの main 以外からはもらえないように、条件も付けています。

GitHub に置くのは ID 4 つだけです。どれも秘密の値ではないので、secrets ではなく Variables にしました。

> **メモ**
>
> 後日談: 審査は提出から約 18 時間で通って、12 月 15 日に [Chrome ウェブストア](<https://chromewebstore.google.com/detail/dpdgjmleoojebcenannplkihhcekijbc>)で公開されました。サイトの `/extension` の入れ方も、ZIP からストアのボタンに切り替えています。

## アイコンを作り直す

最初のアイコンは、文字だけの緑の四角でした。自分の感想は「すごく適当」でした...笑

猫の写真から作る案も出てきましたが、16px まで小さくすると何か分かりません。

![写真から作った案（写真はうちの猫）と、肉球のスタンプの案](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-8131-ae1e-cc113305e847?s=a9bde21cbe55f15828482269ee06d407)

そこで「LGTM にまつわるもの」として、承認のスタンプ、チェックマーク、猫のイラスト、肉球のスタンプの 4 案を並べてもらって、肉球のスタンプを選びました。

ただ、最初の肉球は「若干バランスがきもい」感じだったので、指の並び、大きさ、主球の形を変えた案を並べ直してもらいました。最終的には「肉球の下に LGTM」に決まっています。32px 以下だと文字が読めないので、小さいサイズでは肉球だけにしています。

![肉球の形の調整](https://kt-tech.blog/api/notion-image/436a0ffb-73d1-81fb-bef1-eba2c20cd948?s=e374955baa714f95a409f0060feff808)

## まとめ

- 権限は `activeTab` と `scripting` で足りて、`<all_urls>` は要りませんでした。
- React の入力欄には `execCommand("insertText")` で文字を入れます。
- ストアの初回は人が、2 回目からは Actions が鍵を持たずに提出します。
- AI に作らせたデザインは、案を並べてもらって、選んで、言葉で直してもらうと早く決まりました。

## おわりに

ここまで読んでいただきありがとうございます。

次回は、AI エージェントが PR を承認するときにも LGTM 画像を添えられる MCP サーバーの話を書いていこうと思います。

---

スクリーンショットに写っている写真は、Wikimedia Commons の作品（CC0・パブリックドメイン・CC BY）です。作品名・作者・ライセンスは、LGTMKit の各画像の詳細ページに載せています。
