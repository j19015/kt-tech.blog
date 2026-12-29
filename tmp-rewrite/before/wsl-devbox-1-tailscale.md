# 自宅のWindowsを開発機にする その1: TailscaleでMacとスマホからWSLに入る

- URL: https://kt-tech.blog/blogs/wsl-devbox-1-tailscale
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-09-23
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: WSL2, Claude Code, macOS, tmux

## この記事でわかること

- Tailscaleで自宅WindowsのWSLにMacからSSHで入れるようにする手順
- ログオンしていないと繋がらない原因（Run unattended）
- 再起動テストで「ログオンなし」に見えて実は自動サインインしていた話
- 非対話SSHではWindowsのコマンドにPATHが通らない罠

## 前提

Windows 11 + WSL2（Ubuntu 24.04、systemd有効）、Mac、Tailscaleアカウント

> この記事は「自宅のWindowsを開発機にする」連載のその1です。その2では Mac の開発環境を作業状態ごと WSL に移した話、その3では Claude Code の設定とメモリの移植、その4では Orca を入れてみた話、その5では Orca で仕事用アカウントと会話履歴を扱う話を書いてます。

## きっかけ

普段は MacBook Air で開発しているんですが、家には使っていない Windows のデスクトップ（メモリ15GB・16コア）があって、ずっともったいないなと思ってたんですよね。

やりたいことはシンプルで、

- Mac からデスクトップの WSL に SSH で入って開発する
- スマホの Claude アプリからも、デスクトップ上の Claude Code に指示できる
- デスクトップは電源を入れておくだけで、ログオンしていなくても繋がる

の3つです。つなぐ部分は Tailscale に丸投げすることにしました。

## そもそも Tailscale って何なのか

正直、自分も名前は聞いたことがあるくらいだったので、一旦ざっくり整理しておきます。

Tailscale は、自分の端末同士をつなぐ VPN なんですけど、よくある「会社の VPN サーバーにつなぐ」タイプとはちょっと違っていて、<strong>端末同士が直接つながるメッシュ型の VPN</strong> なんですよね。中身の暗号化には WireGuard という VPN の仕組みを使っているみたいです。

自宅のマシンに外から入ろうとすると、普通は下記みたいな面倒が出てきます。

- ルーターでポート開放をする
- グローバル IP を調べる（しかも変わる）
- 外に向けて SSH を開けるので、セキュリティが気になる

Tailscale だと、各端末にアプリを入れて同じアカウントでログインするだけで、これを全部すっ飛ばせます。端末同士が NAT の内側からでもお互いを見つけて勝手に直接つながってくれるので、ルーターの設定は一切いじってないです。これはかなり楽でした。

あと、いくつか用語も出てくるので、これも軽く。

- <strong>tailnet</strong>: 自分のアカウントにつながっている端末のネットワークのこと。今回は Mac・スマホ・Windows の3台が入っています
- <strong>MagicDNS</strong>: tailnet の中の端末に、IP ではなくホスト名で届くようにしてくれる機能。`ssh kt-desktop` のようにマシン名で打てるのはこれのおかげです
- <strong>直接接続と中継（DERP）</strong>: 端末同士が直接つながれないとき（厳しいネットワークの内側など）は、Tailscale が用意している中継サーバー（DERP）を経由します。通信は暗号化されたままですが、遠回りになる分遅くなります。どっちになってるかは `tailscale status` の表示が `direct` か `relay` かでわかります

料金は、個人向けの Personal プランが無料で、ユーザー6人まで・端末数は無制限です（2026年9月時点）。自分ひとりで数台つなぐくらいなら、まぁ困らないと思います。

## デスクトップ側（ざっくり）

デスクトップ側の準備は、Windows 上の Claude（デスクトップアプリ）と一緒にスクリプトを作りながら進めてました。やってることはだいたい下記のあたりです。

- `.wslconfig` を `networkingMode=mirrored` にして、WSL の sshd を Windows と同じポート22で受けられるようにする（Windows 側の OpenSSH サーバーは止める）
- WSL で systemd を有効にして、`loginctl enable-linger` でログインなしでもユーザーサービスが動くようにする
- タスクスケジューラに「起動時に WSL を立ち上げっぱなしにする」タスクを登録する（ログオンしていなくても動く S4U で）
- WSL 側で herdr と Claude Code の Remote Control を systemd のユーザーサービスとして常駐させる

## Mac 側: Tailscale を入れる

Mac は Homebrew の cask で入れました。

```bash
brew install --cask tailscale-app
```

これ、インストーラの途中で sudo のパスワードを聞いてくるので、Claude Code の Bash ツールからだとそのまま失敗します。なので対話的な入力が要るコマンドは tmux の中で走らせて、パスワードのところだけ自分でアタッチして入れる、というやり方にしてます。パスワードを Claude 側に渡さずに済むのでこれが楽なんですよね。

インストールが終わってアプリを起動すると、同じアカウントでログイン済みのデスクトップがもう見えてました。お、早い。

```bash
tailscale status
tailscale ping kt-desktop   # 同じLAN内なら direct で数ms
```

## SSH の設定

デスクトップ側で作ったスクリプトに Mac 用の `setup-mac.sh` もあって、`~/.ssh/config` に Host を足すところまでやってくれます。ただ自分は結局「desktop」と呼ぶことが多かったので、別名も足しておきました。

```text
Host kt desktop
  HostName kt-desktop
  User koki
  IdentityFile ~/.ssh/id_rsa
  ServerAliveInterval 30
```

これで `ssh desktop` だけで WSL の Ubuntu に直接入れます。Windows を経由せずにいきなり Linux のシェルに入れるのは、mirrored モードのおかげです。地味に嬉しい。

あと割と効くのが Ghostty の terminfo の転送で、これをやっておかないと SSH 先で表示が崩れます。

```bash
infocmp -x xterm-ghostty | ssh desktop -- tic -x -
```

## 罠1: チェックスクリプトの ✘ が誤判定だった

デスクトップ側の状態を確認するスクリプトを SSH 越しに流したら、「起動時に WSL を立ち上げるタスクがない」と ✘ が出たんですよね。

でも PowerShell をフルパスで叩いて確認してみると、タスクはちゃんと登録されていて Running でした。え、あるじゃん..という感じです。原因は、<strong>非対話の SSH セッションだと Windows 側の実行ファイル（</strong><strong>`schtasks.exe`</strong><strong> や </strong><strong>`powershell.exe`</strong><strong>）に PATH が通っていない</strong>ことでした。WSL の interop 自体は動いてるので、フルパスで呼べば普通に動きます。

```bash
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -Command "Get-ScheduledTask WSL-KeepAlive"
```

チェックが ✘ でも、実体を見るまでは信じないほうがいいなと思いました(自分で作ったスクリプトなんですけどね...)

## 罠2: Tailscale の Run unattended が OFF だった

再起動テストもやりました。最初はデスクトップを再起動して、普通にログオンしてから Mac で確認してたんですが、よく考えるとこれだと「ログオンなしでも繋がるか」の確認になってないんですよね。

で、改めて設定を見たら <strong>Tailscale の Run unattended（</strong><strong>`ForceDaemon`</strong><strong>）が OFF</strong> でした。Windows の Tailscale はこれが OFF だと、ユーザーがログオンしていない間は繋がりません。せっかく WSL 側をログインなしで動くように作っても、入口が閉じてたら意味がないという...笑

ちなみにこれは WSL からでも Windows 側の CLI で変えられました。

```bash
"/mnt/c/Program Files/Tailscale/tailscale.exe" set --unattended
"/mnt/c/Program Files/Tailscale/tailscale.exe" debug prefs | grep ForceDaemon
```

## 再起動テストで分かったこと

その上で、再起動してログイン画面のまま触らずに置いておくと、30秒くらいで Tailscale が戻ってきて、Mac から `ssh desktop` で入れて、herdr と Remote Control も active になってました。よし。

ただ、Windows 側を見ると起動の18秒後に explorer が立ち上がってたんですよね。自動ログオンの設定なんてしてないのに、です。画面はロック画面のままでした。う〜ん謎。

これは Windows の「再起動後にサインイン情報を使って自動で準備を完了する」機能で、裏で自動サインインしてからロックしている状態だったみたいです。なので正確には「ログオンなしで動いた」わけじゃなくて、「再起動なら何もしなくても繋がる」ことが確認できた、くらいの感じです。停電のあとの起動みたいにこの機能が効かないケースは、まだ試せてないです(停電待ち...というわけにもいかないので)

## スマホから

スマホにも Tailscale を入れて同じアカウントでログインしたら、Claude アプリの Code の画面にデスクトップの環境（Remote Control）が出てきました。これで外出先からでも、家のデスクトップ上の Claude Code に作業を投げられるようになりました！

## まとめ

- Tailscale で Mac・スマホ・Windows を同じネットワークに入れるだけで、つなぐ部分はほぼ終わる
- Windows 側は Run unattended を ON にしないとログオン前は繋がらない
- 非対話 SSH では Windows のコマンドに PATH が通らないので、チェックはフルパスで
- 再起動テストは「ログオンしない」状態で、Windows 側で本当にログオンしていないかまで見る

次回（その2）は、Mac の開発環境を作業状態ごと WSL に移した話を書こうと思います。
