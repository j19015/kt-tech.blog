# 【Github】コミットの一括変更で草を生やす方法

- URL: https://kt-tech.blog/blogs/xctkvsc2m
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-02-14
- 最終更新: 2026-12-06
- カテゴリ: 学習メモ
- タグ: GitHub

## この記事でわかること

- GitHub の草がある日突然消える原因（コミットのメールアドレスとアカウントの紐づきが外れる）
- filter-branch で全コミットの author / committer を一括変更して草を復活させる手順
- この操作をやっていいリポジトリと、絶対にやってはいけないリポジトリの境界

## 前提

Git が使えること。履歴を書き換えて強制 push するので、自分しか clone していない個人リポジトリであることが前提です。

## 概要

この記事ではコミットを一括変更して草を生やしなおす方法について説明します。

ある日突然、毎日生やしていた草が消えてしまったことがありその時に調べたことを備忘録的に残しておこうと思います。

## 事件

自分の趣味は毎日Githubに草を生やすことでした。

しかしある日、一部の草が突然消えてしまっていることに気づきました。

毎日Githubの草を生やすことを目標にしていた僕は、何かをやらかしたと思いました。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clsm0eqya00003b6p5kxbda2w.png)

## 原因

色々と調べた結果、下記のサイトに辿り着くことができました。

原因は、いくつか登録しているemailの中で、最近使っていないemailを削除したことでした。

私用で使っていたPCのGitのconfigでは`(例)aaa@aaa.com`にしていて、そのemailの登録をGithub上から解除してしまったという感じです。

GitHub の草は、コミットに入っているメールアドレスがアカウントに登録されているものと一致して初めて、自分のものとして数えられるみたいです。なので過去のコミットはそのままなのに、<strong>紐づけ先のメールアドレスを外した瞬間に過去分まとめてノーカウントになる</strong>んですよね。

参考: [GitHub の草が消えたときの対処（zw-kakeru）](<https://zw-kakeru.com/tips/github-kusa-kieta/>)

## 解決方法

解決方法としては下記の記事を見つけることができました（リンクはこの節の最後に貼ってます）。

`filter-branch`を使って履歴の一括変更をした後、`force push`を行うことで解決しました。

```bash
git filter-branch -f --env-filter "GIT_AUTHOR_NAME=GitHubのアカウント名; GIT_AUTHOR_EMAIL=GitHubのメールアドレス; GIT_COMMITTER_NAME=GitHubのアカウント名; GIT_COMMITTER_EMAIL=GitHubのメールアドレス;" HEAD
git push -f origin main
```

> **重要**
>
> <strong>個人のプロジェクトなら問題ありませんが、チームで開発しているものに関しては絶対にやらないでください。</strong>履歴を丸ごと書き換えて強制 push するので、全コミットのハッシュが変わって、他の人が clone しているリポジトリだと全員の手元が壊れます。個人のリポジトリでも、実行前にバックアップ（`git clone --mirror` など）は取っておきましょう。

> **ポイント**
>
> <strong>ちなみに、今の Git だと </strong><strong>`git filter-branch`</strong><strong> は推奨されていません。</strong>実行すると「代わりに `git filter-repo` を使って」という警告が出ます（遅いし地雷が多いのが理由みたいです）。小さな個人リポジトリなら上の手順でも普通に動きますが、コミット数が多い場合は `pip install git-filter-repo` して `git filter-repo --mailmap` を使うほうが速くて安全です。

参考: [git filter-branch でコミットの author を一括変更する（Qiita）](<https://qiita.com/daichiki9180/items/f18f5c06ec826d431d25>)

## おわりに

毎日生やしていた草が突然消えた時は冷や汗をかきました。

多分同じ状況になってしまう方がいらっしゃると思いますので、その方々の助けになれればと思います。

ちなみに、「消えた草を戻す」じゃなくて「コミットした日付自体をずらしたい」場合は、別記事の [コミットの日時を変更して草が生えてる場所をずらす方法](<https://kt-tech.blog/blogs/ww6sa34mo>) で書いてます。
