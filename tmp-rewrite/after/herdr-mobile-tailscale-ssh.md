# 【Herdr】スマホアプリから Mac に入る — Tailscale の ACL と sshd を絞ってからつなぐ

- URL: https://kt-tech.blog/blogs/herdr-mobile-tailscale-ssh
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-11-10
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Terminal, macOS, Claude Code

## この記事でわかること

- Herdr 公式のスマホアプリは herdr-core に SSH で直接つなぐ仕組みで、旧 herdr（TUI）には対応していないこと
- 「Connect a machine」に入れる値（Host・Port・User・認証）と、Mac 側でリモートログインを ON にする必要があること
- Tailscale の ACL を「iPhone → Mac・desktop」「Mac → desktop」のように端末ごとに書く方法
- アプリで鍵を作れなかったので、パスワードログインを Tailscale 経由だけに限った sshd の設定
- Claude Code の ! では sudo のパスワードが入力できないという小さな罠

## 前提

Herdr.app（herdr-core）を Mac で使っていて、Tailscale で Mac と iPhone がつながっている方向けです。Herdr.app 0.1.11 / herdr-core 0.1.17 時点の内容です。

## 概要

この記事では、Herdr の公式スマホアプリを入れて、iPhone から Mac で動いている Herdr（herdr-core）につなぐまでにやったことをまとめておきます。

Herdr のスマホアプリは「そのうち入れる」タスクとして Notion に積みっぱなしにしてたんですが、公式アプリが出ていたので入れてみました。入れたまではよかったんですが、最初に「Connect a machine」という画面が出てきて、何を入れればいいのか正直分かりませんでした...

あと、外から入れる経路が増えるので、ついでに先に Tailscale まわりのセキュリティも見直してます。作業はほぼ Claude Code と相談しながら進めたので、その流れも書いておきます。

## 対象者

- Mac で `Herdr.app`（herdr-core）を使っていて、スマホからも様子を見たい方
- Tailscale を入れたものの、ACL は初期設定のままになっている方
- herdr の連載（[Ghostty + herdr CLI から herdr app に乗り換える](<https://kt-tech.blog/blogs/herdr-app-migration-from-cli>) など）を読んでくださった方

## 動作環境

| 項目 | 内容 |
| --- | --- |
| Mac | MacBook Air（macOS / OpenSSH 10.5） |
| Herdr | `Herdr.app` 0.1.11 / herdr-core 0.1.17 |
| スマホ | iPhone（Herdr 公式アプリ） |
| VPN | Tailscale（Mac・iPhone・自宅の Windows の3台） |

## 公式アプリの仕組み

最初は Claude Code に「Connect a machine に何を入れればいいのか」と聞いたんですが、返ってきたのは非公式アプリ（Herdrup や Heeler など）の話でした...笑 調べた記事がどれも少し前のもので、「Herdr には公式のスマホアプリがない」と書かれていたみたいです。「公式アプリさっき出ましたよ」と伝えて、公式ページ（[herdr.dev/mobile](<https://herdr.dev/mobile/>)）を読み直してもらいました。

公式ページによると、下記のような仕組みです。

- スマホから各マシンの <strong>herdr-core に SSH で直接つなぐ</strong>。Herdr のアカウントや中継サーバーは使わない
- herdr-core が必要で、<strong>Herdr TUI（旧 </strong><strong>`herdr`</strong><strong>）には対応していない</strong>
- 1台つなぐと、SSH の設定にあるホストや Tailscale の端末を候補として出してくれる

ざっくり言うと、つなぐ先のマシンで SSH を受け付けていて、herdr-core が入っていれば良いという感じです。

ここで自分の環境を見ると、Mac は herdr-core が入っているけど SSH は OFF、自宅の Windows（WSL）は SSH は通るけど旧 herdr しか入っていない、という微妙な状態でした。なので、とりあえず Mac につなぐことにしました。

## Tailscale の ACL を端末ごとに絞る

アプリの前に、Tailscale の管理画面を見てもらいました。そしたら ACL は初期設定のままで、「どの端末からどの端末のどのポートにも入れる」状態でした...。新しい端末の承認（Device Approval）も OFF のままでした。

最初は「自分の端末から desktop の SSH だけ」に絞ったんですが、Mac にもつなぐことになったので、下記のように端末ごとに書き直しました。

```json
"hosts": {
    "desktop":     "100.x.x.1",
    "mac":         "100.x.x.2",
    "iphone":      "100.x.x.3",
},
"grants": [
    // iPhone → Mac・desktop
    {"src": ["iphone"], "dst": ["mac", "desktop"], "ip": ["tcp:22", "icmp:*"]},
    // Mac → desktop
    {"src": ["mac"],    "dst": ["desktop"],        "ip": ["tcp:22", "icmp:*"]},
],
```

通るのは SSH（22番）と ping だけで、desktop からはどこにも入れないようにしてます。あと、保存するときにポリシーファイルの `tests` で「この組み合わせは通る・通らない」を自動で確かめるようにもしてもらいました。

注意点としては、端末を IP で指定しているので、登録し直したり機種変更したりするとルールを直す必要があります。新しい端末の承認を ON にしておけば、そのタイミングで気づけるかなと思ってます。

## Connect a machine に入れる値

Mac 側は「システム設定 → 一般 → 共有 → リモートログイン」を ON にします。ここは自分で操作しました。

アプリの「Connect a machine」には下記を入れました。

| 項目 | 入れた値 |
| --- | --- |
| Host | Mac の Tailscale の IP（または `my-mac` のようなマシン名） |
| Port | `22` |
| User | Mac のユーザー名 |
| 認証 | Mac のログインパスワード |

初めてつなぐときに、iPhone 側に `SHA256:...` という値が出てきます。これは Mac が本物かを確かめるためのホスト鍵のフィンガープリントなので、Mac で下記を打って出た値と見比べます。

```bash
for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$f"; done
```

一致したので信頼して進めたら、そのまま入れました！

## パスワードログインを Tailscale 経由だけにする

つながったのは良かったんですが、パスワードで入っているのがちょっと気になりました。というのも、Tailscale の ACL で絞れるのは Tailscale 経由の通信だけなので、カフェとかで同じ Wi-Fi にいる人からは Mac の22番に直接届いてしまうんですよね。

本当は鍵認証に切り替えたかったんですが、アプリの中で鍵を作る項目を探しても見つけられませんでした（自分が見落としてるだけかも）。

そこで、<strong>パスワードで入れるのは Tailscale 経由のときだけ</strong>にしました。`/etc/ssh/sshd_config.d/010-tailscale-only.conf` に下記を置きます。

```text
PasswordAuthentication no
KbdInteractiveAuthentication no
Match Address 100.64.0.0/10,127.0.0.1,::1
    PasswordAuthentication yes
    KbdInteractiveAuthentication yes
Match all
```

`100.64.0.0/10` は Tailscale が端末に割り当てるアドレスの範囲です。反映されたかは `sshd -T -C` で、接続元を変えたときの判定を見られます。

```bash
sudo sshd -t && echo "設定OK"
# Wi-Fi から来た場合（no になってほしい）
sudo sshd -T -C addr=192.168.1.10,user=me,host=x | grep -iE "^(passwordauth|kbdinteractiveauth)"
# Tailscale 経由の場合（yes になってほしい）
sudo sshd -T -C addr=100.64.0.1,user=me,host=x | grep -iE "^(passwordauth|kbdinteractiveauth)"
```

想定どおり前者が両方 `no`、後者が両方 `yes` になって、iPhone からもこれまでどおり入れました。再起動も要らなかったです。戻すときは `sudo rm /etc/ssh/sshd_config.d/010-tailscale-only.conf` です。

ちなみに、このコマンドを最初は Claude Code の `!` で打ったんですが、`sudo: a terminal is required to read the password` で普通に弾かれました。`!` だとパスワードの入力欄が出ないので、クリップボードにコピーしてもらって普通のターミナルで打ちました。

## 感想

公式アプリ自体は「SSH でつなぐだけ」なので、アプリの設定というより、つなぐ先の SSH と Tailscale をどうするかがほぼ全部でした。個人的には、アプリを入れるついでに ACL が初期設定のままだったことに気づけたのが一番大きかったなと思います(今まで割と無防備だった)。

一方で、自宅の Windows は旧 herdr しか入っていないので、公式アプリからはつなげません。まぁ desktop はそんなに使わないので、今回は見送りにしました。

あと、公式ページには「Tailscale SSH なら鍵の設定なしで使える」とも書かれていたので、パスワードをやめたくなったらそっちを試すのもありかなと思っています（多分）。

## おわりに

今回は、Herdr の公式スマホアプリから Tailscale 経由で Mac につなぐまでをまとめました。外から入れる経路を増やすときは、先に ACL と sshd を見直しておくと安心かなと思います。

最後まで読んでいただきありがとうございました。

## 参考文献

- [Herdr for iPhone, iPad and Android](<https://herdr.dev/mobile/>)
- [herdr-core](<https://herdr.dev/core/>)
- [Herdr guide](<https://herdr.dev/guide/>)
- [自宅のWindowsを開発機にする その1: TailscaleでMacとスマホからWSLに入る](<https://kt-tech.blog/blogs/wsl-devbox-1-tailscale>)
