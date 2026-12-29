# 【Github】コミットの日時を変更して草が生えてる場所をずらす方法

- URL: https://kt-tech.blog/blogs/ww6sa34mo
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-02-28
- 最終更新: 2026-12-06
- カテゴリ: 学習メモ
- タグ: GitHub

## この記事でわかること

- コミットには AuthorDate と CommitDate の2つの日時があり、草の位置は AuthorDate で決まること
- git log --pretty=fuller で両方の日時を確認する方法
- --amend と rebase --committer-date-is-author-date の使い分け

## 前提

Git の基本操作（commit / rebase / push）。履歴を書き換えるので、共同作業しているブランチでは行わないこと

## 概要

この記事では、Git のコミット日時を後から変更する方法についてまとめています。

記事を書こうと思った背景としては、プライベートの都合上、PC に触れない日が度々あるのですが、草は生やしておきたいという気持ちはあるので、どうにかして毎日 commit しているように見せたい...という自分と同じような方がいらっしゃると思ったからです。

> **注意**
>
> 履歴の書き換えなので、<strong>チーム開発や業務のブランチでは絶対にやらないでください</strong>。push 済みのコミットを書き換えると、他の人の履歴と食い違って conflict の原因になりかねません。個人のプロダクトだけにしておくのが無難です。

## コミットには日時が2つある

ここがわかってないと、片方だけ直して「あれ、変わらない..?」となりがちです。

| 種類 | 何の日時か | 変え方 |
| --- | --- | --- |
| <strong>AuthorDate</strong> | コミットを<strong>書いた</strong>日時 | `git commit --amend --date` |
| <strong>CommitDate</strong> | コミットが<strong>記録された</strong>日時 | `git rebase --committer-date-is-author-date` |

`git log` はデフォルトだと AuthorDate しか出してくれないので、`--pretty=fuller` を付けて両方確認します。

> **Tips**
>
> <strong>GitHub の草の位置は AuthorDate で決まります。</strong>[GitHub の公式ドキュメント](<https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference>)によると、プロフィールページでは AuthorDate、リポジトリ内では CommitDate がコミットの日時として使われます。`--amend --date` で変わるのは AuthorDate だけなので、リポジトリ側の日時も合わせたいなら両方揃えておきましょう。

## 手順

今回は日付と曜日を変更して、1日前に commit したことにしたいと思います。

### コミット日時の確認

```bash
git log --pretty=fuller
```

`AuthorDate` と `CommitDate` の2行が出ます。

### AuthorDate の修正

直前のコミットを修正するとして、下記のコマンドを打ってみます。曜日はあまり重要ではないみたいなので、それ以外が変わっていれば問題なさそうです。

```bash
git commit --amend --date="Tue Feb 27 01:15:23 2024 +0900"
```

エディタが立ち上がったら、`:wq` を入力して Enter で終了しましょう。

### CommitDate の修正

```bash
git rebase HEAD~1 --committer-date-is-author-date
```

AuthorDate に合わせて CommitDate も書き換えます。これでリポジトリ側の日時も揃います。

### 確認

```bash
git log --pretty=fuller
```

両方の日時が変わってるのを確認したら、GitHub に push します。プロフィールページで草が生えていれば問題なしでしょう！

## まとめ

草の位置をずらしたいときは、AuthorDate を変えればOKです。リポジトリ側の日時も合わせたいときは、CommitDate も揃えます。

個人のプロダクトならやってもいいですが、チーム開発や業務ではやらない方がいいです（conflict の原因になりかねないので...）

ちなみに、メールアドレスの紐づけが外れて過去の草が一気に消えた場合は、原因も対処も別です。そっちは別記事の [コミットの一括変更で草を生やす方法](<https://kt-tech.blog/blogs/xctkvsc2m>) で書いてます。

## 参考リンク

- [git-commit ドキュメント](<https://git-scm.com/docs/git-commit>)
- [git-rebase ドキュメント](<https://git-scm.com/docs/git-rebase>)
