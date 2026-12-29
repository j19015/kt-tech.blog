# 自宅のWindowsを開発機にする その4: Orcaを入れてWSLのリポジトリを扱う

- URL: https://kt-tech.blog/blogs/wsl-devbox-4-orca
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-09-23
- 最終更新: 2026-12-17
- カテゴリ: 設定・環境構築
- タグ: Claude Code, WSL2, Terminal, Ghostty, GitHub

## この記事でわかること

- WindowsでGhosttyを使いにくい理由と代わりの選択肢
- Orcaは初期設定でClaudeを許可確認なしで起動する
- 実行環境をWSLにしてもghはWindows側に要る
- 既定のWSLディストロが別物だった罠と、CLIでのリポジトリ登録

## 前提

その3までの状態（WSLに開発環境とClaude Codeの設定が移植済み）

> この記事は「自宅のWindowsを開発機にする」連載のその4です。その1〜3で Mac とスマホから使える状態になったので、今回はデスクトップの前に座って使うときの話です。

> **ポイント**
>
> <strong>2026年12月の追記</strong>
>
> この記事は2026年9月に書いたものです。その後、12月上旬に出た v1.4.292 で、試験機能だった WSL ホストが標準で有効になりました。
>
> WSL ホストは、WSL のディストロの中で小さな Orca のサーバーを動かす仕組みです。git やファイル操作、ターミナルは Windows のパス越しではなく Linux の中で動きます。この記事のように、設定ファイルを書き換えて Windows 側から WSL を呼ぶやり方とは作りが違います。
>
> これから Orca を入れる人は、WSL ホストを使うのがいいと思います。Settings の Remote Orca servers にある「Add WSL distro」から、ディストロを選んで追加できます。
>
> すでにプロジェクトを登録している人は、下記のあたりを見ておくといいと思います。
>
> - `\\wsl.localhost` のパスで登録したプロジェクトは、移すまで Windows 側から動いたままです。サイドバーのメニューにある「Move to ディストロ名 host…」で移せます
> - ディストロが起動していて、ターミナルやエージェントが止まっているときは、Orca が自動で移すこともあります
> - 止めたいときは、Settings の Remote Orca servers にある「WSL distros as hosts」をオフにします
>
> その5で書いた起動ラッパーや会話履歴の共有は、Windows 側から WSL を呼ぶ前提で作ったものです。WSL ホストに移したあとも同じように動くかは、移したら一度確かめておくと安心です。詳しくは公式の [WSL Hosts のドキュメント](<https://orca.dev/docs/wsl-hosts>) にまとまってます。

## 最初は Ghostty を使いたかった

Mac では Ghostty + herdr で Claude Code のセッションを管理しているので、デスクトップでも同じことがしたかったんですよね。でも色々調べてみると、下記のような状況でした。

- Ghostty の公式の Windows 版はまだない
- WSL の GUI 機能（WSLg）で Linux 版を動かす手はあるけど、公式にはサポート外で、起動直後に落ちる報告もある。日本語入力の設定も別途要る
- Ghostty 互換の Windows 版はコミュニティにあるけど、まだ若いプロジェクト

なので、素直にやるなら「Windows Terminal から WSL の herdr につなぐ」が一番堅いかなという結論になりました。herdr は WSL 側で常駐してるので、Mac からも同じセッションに入れます。(Ghostty はちょっと残念)

ただせっかくなので、複数の coding agent を git worktree ごとに並べて動かせる Orca（`stablyai/orca`）を試してみることにしました(新しいものは一旦触りたい)。Windows にも対応していて、WSL 上のリポジトリも扱えます。

## インストール

GitHub Releases の `orca-windows-setup.exe` を WSL から Windows のダウンロードフォルダに落として、署名だけ確認してから、デスクトップの前に座ってダブルクリックしました。

```bash
powershell.exe -NoProfile -Command "(Get-AuthenticodeSignature C:\Users\<ユーザー>\Downloads\orca-windows-setup.exe).Status"
```

SSH 越しにインストーラを起動しても、WSL を立ち上げているのが「ログオンしていなくても動くタスク」なので、画面に出ない裏側で動いちゃうんですよね。GUI のものは素直に自分で起動するのが早いです。

## 初期設定で Claude が許可確認なしで起動する

入れた直後の設定ファイル（`%APPDATA%\orca\profiles\...\orca-data.json`）を見ていたら、ちょっと気になるところがありました。各エージェントの起動引数の既定値が下記みたいになってたんです。

```json
"agentDefaultArgs": {
  "claude": "--dangerously-skip-permissions",
  "codex": "--dangerously-bypass-approvals-and-sandbox",
  "gemini": "--yolo",
  ...
}
```

並列で回すツールとしては確かに楽なんですが、自分は Claude Code の auto mode と許可確認で「本番対象の削除は止める」みたいな運用をしているので、これだと全部素通りになっちゃいます。なので Orca を終了してから、`claude` の引数を空にしました。起動中に書き換えると終了時に上書きされるので、必ず終了してからにしてください。

正直びっくりしたので、Orca を入れたらまずこの既定値を見ておくといいかなと思います。

## 実行環境を WSL にする

同じファイルで、ターミナルとエージェントの実行環境も WSL に寄せました。

```json
"terminalWindowsShell": "wsl.exe",
"terminalWindowsWslDistro": "Ubuntu",
"localAccountRuntime": "wsl",
"localAccountWslDistro": "Ubuntu"
```

これで Orca のターミナルは WSL の Ubuntu で開き、Claude Code も WSL 側のものが動くようになりました。ただ、このあとにこの設定が勝手に戻ってた件もあって...それはその5で書いてます。

## 罠1: gh は Windows 側にも要る

起動してみると「gh をインストールして」と言われました。WSL には gh を入れてあるんですが、PR 一覧とかの GitHub 連携は実行環境と関係なく Windows 側の gh を見に行くみたいです。

管理者権限は使いたくなかったので、zip 版をユーザーのフォルダに展開してユーザー PATH に足してます。

```bash
# WSL から Windows 側に gh を置く
unzip -qo gh.zip -d /mnt/c/Users/<ユーザー>/AppData/Local/Programs/gh
# ユーザー PATH に追加（PowerShell）
[Environment]::SetEnvironmentVariable("Path", "$p;$env:LOCALAPPDATA\Programs\gh\bin", "User")
```

ログインは WSL 側と Windows 側で別々に `gh auth login --web` が要ります。デバイスコード方式なので、コードさえ出せば Mac のブラウザから承認できるのが地味に助かりました。PATH を足したあとは Orca の再起動が必要です。

## 罠2: 既定の WSL ディストロが別物だった

Orca の設定ファイルを見ていたら `ubuntu-22.04` という名前が出てきて、`wsl.exe -l -v` で確認したら Ubuntu が2つ入っていました。しかも既定は開発環境を作ってないほうの 22.04 でした。

```text
  NAME            STATE           VERSION
* Ubuntu-22.04    Running         2
  Ubuntu          Running         2
```

Orca はディストロを明示してたので大丈夫でしたが、Windows Terminal から「WSL」を開くと違うほうに入って混乱するところでした。`wsl.exe --set-default Ubuntu` で切り替えてます。昔入れたものって忘れますよね...

## リポジトリの登録は CLI で

Orca には CLI が同梱されていて（`resources\bin\orca.exe`）、WSL から呼べます。リポジトリは `\\wsl.localhost\` のパスで登録できました。

```bash
orca.exe repo add --path '\\wsl.localhost\Ubuntu\home\koki\dev\private\<リポジトリ>' --json
```

気をつけるところは下記くらいです。

- CLI には登録を外すコマンドがないので、外すのは画面から。最初に全部登録してしまって、あとで普段触らないものを手で外す羽目になりました笑
- git 管理外のフォルダは `Not a valid git repository` で弾かれる。今回は desktop 側だけ `git init` して登録しました

なので、Orca には普段よく触るリポジトリだけを出すようにしてます。最終的には、仕事のリポジトリ4つとプライベートのリポジトリ4つになりました。

## アイコンを付ける

リポジトリが並ぶと、全部同じグレーの丸で見分けがつかないんですよね。で、Orca のコードを覗いてみたら、設定ファイルの repos と projects に `repoIcon` と `badgeColor` を持たせられるようになってました。`repoIcon` は絵文字・lucide のアイコン名・画像の3種類です。

```json
{
  "displayName": "<リポジトリ>",
  "badgeColor": "#16a34a",
  "repoIcon": { "type": "emoji", "emoji": "🧾" }
}
```

ここも起動中に書くと終了時に上書きされるので、完全に終了してからです。しかも Orca はウィンドウを閉じてもタスクトレイに残るので、「閉じたのに書き換えが消える」というのを一回やらかしました。笑 タスクトレイから終了するのが確実です。

仕事のリポジトリを同じ色にしておくと、どれが仕事でどれが個人か一目でわかるので、地味に便利です。

## ここから先

ここまでで一応動くようにはなったんですが、実際に使い始めたら、仕事用の Claude アカウントが切り替わらないとか、過去の会話が出てこないとか、問題が次々出てきました...そのあたりは次のその5にまとめてます。

## 連載の一覧

- [その1: Tailscale で Mac とスマホから WSL に入る](<https://kt-tech.blog/blogs/wsl-devbox-1-tailscale>)
- [その2: Mac の開発環境を作業状態ごと WSL に移す](<https://kt-tech.blog/blogs/wsl-devbox-2-migrate-env>)
- [その3: Claude Code の設定とメモリを引っ越す](<https://kt-tech.blog/blogs/wsl-devbox-3-claude-code-config>)
- その4: Orca を入れて WSL のリポジトリを扱う（この記事）
- [その5: Orca で仕事用アカウントと会話履歴を正しく扱う](<https://kt-tech.blog/blogs/wsl-devbox-5-orca-accounts-history>)

次回（その5）で連載は最終回です。もう少しだけお付き合いください。
