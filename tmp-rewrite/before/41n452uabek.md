# 【Git】commitメッセージをおしゃれにしたい！

- URL: https://kt-tech.blog/blogs/41n452uabek
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-05-02
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: GitHub

## この記事でわかること

- gitmoji の絵文字と用途の対応表（よく使う 13 種類だけ）
- commit template に一覧を書いて、毎回調べなくても済むようにする方法
- git config での登録と、リポジトリ単位で使い分けるやり方

## 前提

Git が使えること。ターミナルでファイルを作成・編集できれば十分です。

## 概要

commitをするときに `feat: ~~~を修正した` という風に、ただ文字を羅列しているだけでなんか見づらいなぁと思ったことはないでしょうか。この記事では <strong>gitmoji</strong> を使って commit メッセージの頭に絵文字を付けて、おしゃれに、何をしたcommitなのかわかりやすくすることをゴールにしています。

(文字だけで書くことを悪いと言っているわけではありません！！)

<strong>ログを一覧したときに種類がパッと目で拾える</strong>ようになるのが狙いです。

## 使う絵文字を決める

パッとどういう絵文字を使うべきか浮かんでこなかったので、今回は [gitmoji](<https://gitmoji.dev/>) と同じ絵文字を使ってみます。全部覚える必要はないので、とりあえず使いたいやつだけ出してみました。

| 用途 | 絵文字 | コード |
| --- | --- | --- |
| 初めてのコミット | 🎉 | `:tada:` |
| 新機能 | ✨ | `:sparkles:` |
| バグ修正 | 🐛 | `:bug:` |
| リファクタリング | ♻️ | `:recycle:` |
| ドキュメント | 📚 | `:books:` |
| デザイン・UI/UX | 🎨 | `:art:` |
| スタイル修正 | 💄 | `:lipstick:` |
| パフォーマンス改善 | 🐎 | `:racehorse:` |
| テスト | 🚨 | `:rotating_light:` |
| 設定・ツール | 🔧 | `:wrench:` |
| コード・ファイルの削除 | 🔥 | `:fire:` |
| 作業中 | 🚧 | `:construction:` |
| バージョンタグ | 🔖 | `:bookmark:` |

## テンプレートを用意する

毎回どの絵文字だったか思い出すのは正直面倒なので、commit template に一覧を書いておきます。`git commit` したときにエディタに表示されて、`#` で始まる行はコミットメッセージには含まれません。

### ファイルを作成

```bash
vi ~/.commit_template
```

エディタが開いたら下記のようにtemplateを書きます。

```javascript
# ==== Format ====
# :emoji: Subject
#
# 本文（任意・なぜそうしたかを書く）
#
# ==== Emojis ====
# 🎉 :tada:              初めてのコミット
# ✨ :sparkles:          新機能
# 🐛 :bug:               バグ修正
# ♻️  :recycle:           リファクタリング
# 📚 :books:             ドキュメント
# 🎨 :art:               デザイン・UI/UX
# 💄 :lipstick:          スタイル修正
# 🐎 :racehorse:         パフォーマンス改善
# 🚨 :rotating_light:    テスト
# 🔧 :wrench:            設定・ツール
# 🔥 :fire:              コード・ファイルの削除
# 🚧 :construction:      作業中
# 🔖 :bookmark:          バージョンタグ
```

### Git に登録する

```bash
git config --global commit.template ~/.commit_template
```

> **Tips**
>
> `--global` を付けると全リポジトリに適用されます。<strong>特定のプロジェクトだけで使いたい場合</strong>は、そのリポジトリ内で `--global` を外して実行すればOKです。チームで開発している場合は、絵文字の運用を事前に決めておかないと多分揉めます。

## コミットしてみる

`git commit`（`-m` を付けない）を実行すると、エディタにテンプレートが表示されるので、それを参考に絵文字を選んでメッセージを書いて、pushまでしてみましょう。

GitHub 上で絵文字が出ていたら問題なしです！

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clvoqdvvc00003b6ro8tktqbt.png)

## まとめ

- 絵文字と意味の対応は [gitmoji](<https://gitmoji.dev/>) が事実上の標準
- <strong>commit template に一覧を書いておく</strong>と、毎回調べずに済む
- `#` で始まる行はコミットメッセージに入らないので、カンニングペーパーとして置いておける
- `-m` を付けるとテンプレートが出ないので、慣れるまでは `git commit` だけで打つ

絵文字はいろいろなものを使えたりするので便利だなと思いました。

`feat`とか`refactor`とか見ても、英語があまり得意ではない自分からするとパッと見で意味がすっと入ってこない時期がGit初心者の時にはあったので、絵文字つける文化があるとGit初心者がコミットメッセージを理解しやすくなるのかな..なんて思ったりもしました。

## 参考リンク

- [gitmoji](<https://gitmoji.dev/>)
- [git-config commit.template](<https://git-scm.com/docs/git-config#Documentation/git-config.txt-committemplate>)
