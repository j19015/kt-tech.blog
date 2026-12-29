# 【GitHub】ディレクトリごとに git と gh のアカウントを自動で切り替える

- URL: https://kt-tech.blog/blogs/switch-github-account-per-directory-git-gh
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-03
- 最終更新: 2026-12-24
- カテゴリ: 設定・環境構築
- タグ: GitHub, zsh, macOS

## この記事でわかること

- gh の有効アカウントが違うと、自分のリポジトリでも権限エラーになること
- git の includeIf で、特定のディレクトリだけユーザーと credential helper を差し替える方法
- 空の helper = で、グローバル側の credential helper をリセットする理由
- gh はディレクトリごとの切り替えが無いので、zsh のラッパー関数で GH_TOKEN を付ける方法

## 前提

macOS と zsh で、gh CLI に複数の GitHub アカウントでログインしている前提です。remote は HTTPS を想定しています。

## 概要

この記事では、1台の Mac で個人用と会社用の GitHub アカウントを使い分けているときに、作業しているディレクトリに合わせて git と gh CLI のアカウントを自動で切り替える方法について書きます。

きっかけは割と小さなことで、個人のリポジトリで dependabot の PR の CI が落ちていたので `gh run rerun` で再実行しようとしたら、権限エラーで弾かれました。原因は gh の有効アカウントが会社のアカウントになっていたことでした。

これまでは毎回トークンを付けて叩く運用でごまかしていたのですが、正直めちゃくちゃ面倒だったので、この機会にちゃんと設定してみました。

> **ポイント**
>
> <strong>2026年12月23日の追記</strong>
>
> 2026年12月16日に出た GitHub CLI v2.108.0 から、`gh auth login` でブラウザを使ってログインすると、期限つきのトークンが発行されるようになりました。トークンは数時間で切れますが、gh が自動で更新します。すでにログイン済みのアカウントは、今までどおり使えます。
>
> この記事の設定は、そのままで大丈夫だと思います。ラッパー関数も会社用の credential helper も、毎回 `gh auth token` でトークンを取り出しているためです。公式ドキュメントによると、`gh auth token` は期限が切れたトークンを更新してから出力します。
>
> 気をつけたいのは、取り出したトークンをファイルに書いたり、`export` で環境変数に入れたままにしたりして使い回すことです。保存したトークンは gh が更新できないので、数時間で使えなくなります。必要になるたびに `gh auth token` を呼びましょう。
>
> この追記は公式ドキュメントをもとに書いています。詳しくは[「Authenticating with GitHub CLI」](<https://docs.github.com/en/github-cli/github-cli/authenticating-with-github-cli#using-expiring-refreshable-tokens>)と[gh auth token のマニュアル](<https://cli.github.com/manual/gh_auth_token>)にあります。

## 対象者

対象者は下記のような方です。

- 1台の PC で個人用と会社用など、複数の GitHub アカウントを使い分けている方
- `gh auth login` で複数のアカウントにログインしているけど、切り替えは毎回手でやっている方
- 会社のリポジトリに個人のアカウントで commit してしまわないか気になっている方

## 動作環境

| 項目 | バージョン |
| --- | --- |
| OS | macOS 27.2 |
| git | 2.48.1 |
| gh | 2.99.0 |
| シェル | zsh 5.9 |

記事中のアカウント名やディレクトリは仮のものです。個人用を `personal-account`、会社用を `work-account`、会社のリポジトリを置いているディレクトリを `~/work/` としています。

## 起きたこと

### gh run rerun が権限エラーになる

失敗した CI を再実行しようとして、下記のコマンドを叩きました。

```bash
gh run rerun <run-id> --failed
```

すると下記のエラーで弾かれました...。

```text
run <run-id> cannot be rerun; Must have admin rights to Repository.
```

`gh auth status` を見てみると、2つのアカウントにログインしていて、有効（Active）になっていたのは会社のアカウントの方でした。gh は複数のアカウントにログインできるのですが、コマンドを叩いたときに使われるのは有効なアカウント1つだけです。

試しに個人のアカウントのトークンを明示して叩いてみたら、普通に通りました。

```bash
GH_TOKEN=$(gh auth token -u personal-account) gh run rerun <run-id> --failed
```

`gh auth token -u` で指定したアカウントのトークンを取り出せて、`GH_TOKEN` が設定されていると gh はそっちを優先して使ってくれます。地味に便利です。

### それまでの運用

実はこれまでも、有効アカウントは会社のままにしておいて、個人のリポジトリで gh を使うときは毎回 `GH_TOKEN=$(gh auth token -u personal-account)` を前に付けていました。git の push も同じ問題があるので、個人のリポジトリごとに local の config に credential helper を書く、という感じです。

リポジトリを作るたびにこれをやるのは割と面倒ですし、付け忘れると今回みたいに分かりにくいエラーで止まるんですよね。

最近は Claude Code に gh を叩いてもらうことも多いのですが、今回詰まったのもまさにエージェントが `GH_TOKEN` を付けずに叩いたときでした。人もエージェントも、何も考えずに `gh` を叩けば正しいアカウントになる状態にしておくのが一番だなと思い、設定を見直すことにしました。

## やったこと

方針は下記の通りです。

- gh の有効アカウント（デフォルト）は個人にする
- `~/work/` の下にいるときだけ会社のアカウントに切り替える
- git は `includeIf`、gh は zsh のラッパー関数で切り替える

会社のリポジトリは1つのディレクトリにまとまっているので、そっちを例外にした方が条件を書きやすいかなと思ってこうしてます。

### 1. gh の有効アカウントを個人にする

`gh auth switch` で有効アカウントを個人に切り替えます。

```bash
gh auth switch -h github.com -u personal-account
```

`gh auth status` で、個人のアカウントに `Active account: true` が付いていれば OK です。

### 2. git は includeIf で会社ディレクトリだけ設定を差し替える

グローバルの `~/.gitconfig` は下記のような感じです。credential helper は `gh auth setup-git` で入る `gh auth git-credential` で、これは有効アカウント（＝個人）のトークンを使います。

```text:~/.gitconfig
[user]
	name = personal-account
	email = personal@example.com
[credential "https://github.com"]
	helper =
	helper = !/opt/homebrew/bin/gh auth git-credential
[includeIf "gitdir:~/work/"]
	path = ~/.gitconfig-work
```

`includeIf "gitdir:~/work/"` は、リポジトリの `.git` の場所がパターンに一致したときだけ `~/.gitconfig-work` を読み込む、という設定です。末尾を `/` にしておくと配下のディレクトリが全部対象になります。

そして会社用の `~/.gitconfig-work` は下記です。

```text:~/.gitconfig-work
[user]
	name = work-account
	email = work-account@example.com
[credential "https://github.com"]
	helper =
	helper = "!f() { test \"$1\" = get || exit 0; echo username=work-account; echo \"password=$(gh auth token --user work-account)\"; }; f"
```

ポイントは `helper =` の空の行です。credential helper は複数書くと上から順に試されるリストになるので、そのまま足すだけだとグローバル側の helper（個人のトークン）が先に使われちゃいます。空文字列を設定するとそれまでのリストがリセットされるので、会社のディレクトリでは会社用の helper だけが使われる、という感じです。

helper の中身は、git から `get` で呼ばれたときだけ会社のアカウントのトークンを返す小さな関数です。

ちなみに、この設定はもともと入っていたのですが、`includeIf` の対象が会社ディレクトリの中の1つのサブディレクトリだけになっていました。なのでそれ以外の会社のリポジトリでは、個人のアカウントで commit される状態だったんですよね。今回見直していて気づいたので、親のディレクトリに広げています。正直ちょっとヒヤッとしました。

### 3. gh は zsh のラッパー関数で切り替える

gh 自体には、ディレクトリごとにアカウントを切り替える機能は無さそうでした（多分）。なので `~/.zshrc` に `gh` という名前の関数を書いて、`~/work/` の下にいるときだけ `GH_TOKEN` を付けて本物の gh を呼ぶようにしました。

```bash:~/.zshrc
gh() {
  if [[ -z "$GH_TOKEN" && "$PWD/" == "$HOME/work/"* ]]; then
    GH_TOKEN="$(command gh auth token -u work-account)" command gh "$@"
  else
    command gh "$@"
  fi
}
```

細かいところですが、気をつけたのは下記の3つです。

- `"$PWD/"` と末尾にスラッシュを付けて比べています。こうすると `~/work` の直下にいるときも一致しつつ、`~/work2` のような名前が前方一致してしまうのを防げます
- 関数の中で `gh` を呼ぶと自分自身を呼んでしまうので、`command gh` で本物の gh を呼んでいます
- `GH_TOKEN` を明示して叩いたときは、そっちを優先するようにしています

### 4. 確認

個人のリポジトリと会社のリポジトリで、それぞれ下記を叩いて確認しました。

```bash
git config user.email
gh api user -q .login
printf "protocol=https\nhost=github.com\n\n" | git credential fill | grep username
```

3つ目は git が実際に使うアカウントを見るためのものです。トークンもそのまま出てくるので `grep username` で絞っています。

`~/work/` の下だと下記のように会社のアカウントが出て、それ以外では個人のアカウントが出ていれば OK です。

```text
work-account@example.com
work-account
username=work-account
```

## 注意点

- gh の切り替えは zsh の関数なので、bash のスクリプトや GUI のアプリから呼ばれる gh には効きません。その場合は有効アカウント（個人）で動きます。git の方は git 自体の設定なので、どこから呼んでも効きます
- remote が SSH（`git@github.com:...`）の場合は、どのアカウントになるかは SSH の鍵で決まるので credential helper は関係ありません。commit の作者は `includeIf` で切り替わります
- すでに開いているターミナルには `source ~/.zshrc` が必要です

## 感想

毎回 `GH_TOKEN` を付ける運用から解放されたのが、個人的には一番ありがたいです。

あと、`includeIf` の範囲が狭くなっていたのは、今回の件が無かったら多分ずっと気づいていなかったと思います。設定は一度書いたら見直さないので、たまに `git config user.email` を叩いて確かめるくらいはした方がいいなと思いました。

gh にも git の `includeIf` みたいな仕組みがあればいいのに...というのが正直なところです。

## おわりに

今回の記事では、ディレクトリごとに git と gh のアカウントを自動で切り替える方法について書きました。

同じように複数のアカウントを使い分けている方の参考になれば幸いです。

## 参考文献

[https://git-scm.com/docs/git-config#_conditional_includes](<https://git-scm.com/docs/git-config#_conditional_includes>)

[https://git-scm.com/docs/gitcredentials](<https://git-scm.com/docs/gitcredentials>)

[https://cli.github.com/manual/gh_auth_switch](<https://cli.github.com/manual/gh_auth_switch>)

[https://cli.github.com/manual/gh_auth_token](<https://cli.github.com/manual/gh_auth_token>)

[https://cli.github.com/manual/gh_auth_setup-git](<https://cli.github.com/manual/gh_auth_setup-git>)

[https://cli.github.com/manual/gh_help_environment](<https://cli.github.com/manual/gh_help_environment>)
