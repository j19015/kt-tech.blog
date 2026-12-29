# 【実装】herdr app の mod をエージェントに書かせる — 公式ガイドの頼み方とギャラリーの使い方

- URL: https://kt-tech.blog/blogs/herdr-app-mod-by-agent
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-12
- 最終更新: 2026-12-12
- カテゴリ: 実装
- タグ: Terminal, macOS, Claude Code

## この記事でわかること

- herdr app の公式ガイドは、mod をエージェントに書かせる前提で作られていること
- エージェント向けの説明書は起動のたびに書き出され、自分のメモも別のファイルで足せること
- エージェントは同梱 mod を複製してから直し、herdr-app check が通るまで終わらせないこと
- ギャラリーの mod は1行で入るがレビューされていないので、入れる前に見るところ
- 自分の mod は GitHub のトピック herdr-mod を付けて公開できること

## 前提

herdr app を使っていて、Claude Code などのエージェントをその中で動かしている方向けです。2026年12月時点の公式ガイドとエージェント向けの説明書に基づきます。mod の基本は前の記事（Files パネルの拡張）で書いています。

[Files パネルの拡張](<https://kt-tech.blog/blogs/herdr-app-mod-file-preview>)と[サイドバーの作り替え](<https://kt-tech.blog/blogs/herdr-app-sidebar-customize>)の記事では、同梱の mod を複製して自分で書き換えてきました。ただ公式サイトの Guide を読み直したら、mod は自分で書くより「エージェントに頼む」前提で作られているんですよね。

ギャラリーを見ると、mod はもう1507件あります（2026年12月11日時点）。11月8日の時点では435件だったので、1か月ほどで3倍以上に増えています。みんなエージェントに書かせているんだろうなと思い、公式の手順をまとめてみました。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - 公式の Guide と `AGENTS.md` で、エージェントに mod を書かせる流れを確かめる
> - 頼み方の例と、エージェントが守る決まりを並べる
> - ギャラリーの mod を入れる手順と、入れる前に見ておくところをまとめる
> - 自分の mod をギャラリーに載せる方法をまとめる

## はじめに

前の2本では型定義（`gpui-kit.d.ts`）や同梱の mod を読みながら書き換えていました。正直、これがなかなか大変でした。メソッド名を grep で探して、`herdr-app check` を通して、の繰り返しです。

一方で公式の Guide は見出しからして「Ask your agent.」です。herdr app は設定も UI も `~/.config/herdr-app` の中のファイルでできていて、そこにエージェント向けの説明書が置かれています。なので「何を変えたいか」を伝えれば、エージェントがファイルを書き換えてくれる、という作りです。

この記事は公式の Guide と `AGENTS.md`（2026年12月時点）を読んでまとめたものです。

## 対象読者

- herdr app を使っていて、mod を足したいけど JavaScript を書くのは面倒な方
- Claude Code や Codex などのエージェントを herdr app の中で動かしている方
- ギャラリーの mod を入れてみたいけど、中身が気になる方

---

## 公式の Guide の手順

公式の [Guide](<https://herdr.dev/guide/>) の「Get going」に書かれている手順は3つだけでした。

1. herdr app を入れる
1. タブバーの「+」からエージェントを起動する（Claude Code、Codex、任意のプログラム）
1. エージェントに `Read ~/.config/herdr-app/AGENTS.md` と伝える

Guide いわく、3つ目の `AGENTS.md` が「これがチュートリアルのすべて」だそうです。中身はエージェント向けの説明書で、コマンド、ファイルの置き場所、mod の API、守る決まりが全部書かれています。人が読んでも分かる書き方なので、一度目を通しておくと安心です。

`AGENTS.md` は app が起動するたびに書き出します。なので、入っている app のバージョンと中身が常にそろっています。ネットの記事より新しい情報が手元にある、というのは嬉しいポイントです。

逆に言うと、`AGENTS.md` を自分で編集しても次の起動で上書きされます。自分のメモを足したいときは、同じフォルダに `AGENTS.local.md` を置きます。`AGENTS.md` の冒頭に「`AGENTS.local.md` があればそれも読む」と書かれていて、エージェントが一緒に読む仕組みです。

例えば前の記事で作った `my-layout` を使っていることを、下記のように書いておくと毎回説明しなくて済みます。

```markdown
# 自分用のメモ
- 普段は my-layout を使っている。mod を足すときは my-layout に入れる
- Files パネルは my-files（同梱の files の複製）を使っている
- キーを変えるときは、変える前に聞いてほしい
```

## 頼み方の例

Guide の「Things to ask」には、そのまま使える頼み方が並んでいます。mod に関係するものを抜き出すと下記のとおりです。

| 頼み方（公式の例） | エージェントがやること |
| --- | --- |
| Make me a layout where my agents are cards in columns: needs you, working, done. | エージェントを列ごとのカードで並べる新しいレイアウトを、今のレイアウトの隣に足す |
| Put a timer on each tab: how long its agent has been working. | 同梱のタブバーを複製し、その複製にタイマーを足す |
| When an agent needs me, send a notification to my phone with ntfy. | エージェントの状態を見て ntfy で通知する小さな mod を足す |
| Use a light theme, Geist Mono at 15, and a softer sound when an agent needs me. | テーマ、フォント、通知音の設定を書き換える |

日本語で頼んでも問題ないと思います。書くのは作り方より「何が見たいか」の方です。タイマーの例も「各タブに、そのエージェントが動いている時間を出して」と書いているだけで、どの mod をどう直すかはエージェントが `AGENTS.md` を読んで決めます。

新しくレイアウトを足した場合は `Ctrl+Shift+L` で元のレイアウトと切り替えられます。今のレイアウトはそのまま残るので、気に入らなければ戻すだけです。

## エージェントが守る決まり

`AGENTS.md` には mod を書くときの決まりがまとまっています。前の記事で自分が手でやっていたことが、そのまま書かれていました。

| 決まり | 中身 |
| --- | --- |
| 同梱の mod は複製してから直す | 同梱の mod とレイアウトは読み取り専用で、起動のたびに戻る。`mod.clone` と `layout.clone` で複製する |
| 1つの mod に1つの機能 | 別の機能は別の mod に分ける |
| 変えたら毎回 check する | `herdr-app check <mod のフォルダ>` が通るまで「できた」と言わない。app の画面でも確かめる |
| 使っているキーは勝手に変えない | 置き換える前に人に聞く。Ctrl+C や Ctrl+D などは選ばない |
| 色は `theme()` から取る | ユーザーのテーマに合わせるため |
| タイマーは `cx.timer` | `setTimeout` は使わない。重い処理は `exec` か `fetch` に回す |

特に「check が通るまで終わらせない」が書かれているのは助かります。保存した mod がエラーになった場合も、前のバージョンが動き続け、エラーは `herdr-app status` に出ます。エージェントはこのエラーを見て自分で直してくれるはずです。

エージェントが使うコマンドも `AGENTS.md` に載っています。自分で確かめたいときにも使えます。

```bash
# mod を一度読み込んで描画し、問題があれば 0 以外で終わる
herdr-app check ~/.config/herdr-app/mods/<name>

# 今の画面と、ファイルや mod のエラーを出す
herdr-app status

# 使えるコマンドと引数の一覧
herdr-app commands

# 画面を操作するための説明書（エージェント向け）
herdr-app --skill
```

ちなみに画面が操作できないほど崩れたときは、`Ctrl+Alt+Shift+Escape` で今のレイアウトと `keys.json` を退避して、標準の `main` レイアウトに戻せます。これは覚えておいた方がいいです。

## ギャラリーの mod を入れる

[ギャラリー](<https://herdr.dev/gallery/?type=mods>)の mod のページには、コピーする1行が置かれています。下記のような形です。

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/<作者>/<mod の名前>
```

これをエージェントに貼ると、`AGENTS.md` の手順に沿って入れてくれます。流れは下記のとおりです。

1. mod の `RECIPE.md` とすべてのファイルを、書き込む前に読む
1. mod がネットワークにつなぐか、プログラムを実行するか（`exec` や `hc`）、自分のフォルダの外のファイルを読むかを人に伝える
1. ファイルをコピーする。名前がかぶったら上書きせず、新しい方の名前を変える
1. `herdr-app check` を通す

> **注意**
>
> <strong>注意点</strong>
>
> mod のページには「Herdr は mod をレビューしていない」と書かれています。`AGENTS.md` にも、mod は信頼したコードとして動き、コマンドの実行とネットワークへのアクセスに制限が無いと書かれています。
>
> ギャラリーは GitHub の公開リポジトリから集められていて、誰でも載せられます。エージェントが手順2で伝えてくれる内容は、入れる前にちゃんと読んでおきましょう。

外部へのアクセスが気になる場合は、頼み方に一言足しておくのも手だと思います。

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/<作者>/<mod の名前>
入れる前に、ネットワークへのアクセスと実行するコマンドを一覧にして見せてください。私が OK するまでファイルはコピーしないでください。
```

## 自分の mod をギャラリーに載せる

逆に自分の mod を公開する方法も `AGENTS.md` に書かれています。

1. mod のフォルダを GitHub の公開リポジトリに置く（複数あるなら1つずつフォルダを分ける）
1. `RECIPE.md` とスクリーンショットを付ける
1. リポジトリにトピック `herdr-mod` を付ける（レイアウトなら `herdr-layout`）

これで1時間以内にギャラリーに出てきます。

面白いのは `RECIPE.md` の考え方です。`AGENTS.md` では「空のフォルダから別のエージェントが同じものを作れるための指示書」と説明されています。書く順番も決まっていて、名前とプレビュー、見た目、動き、何で作っているか、気をつける点、完成したと判断する方法、の順です。

ファイルが入れる側の app のバージョンで動かないときは、エージェントが `RECIPE.md` から作り直します。mod の API はまだバージョンごとに変わっているので、コードよりも「何を作りたいか」を残しておく方が長持ちする、という考え方なんだと思います。

## まとめ

- herdr app の mod はエージェントに `~/.config/herdr-app/AGENTS.md` を読ませて「何が見たいか」を頼むのが公式のやり方
- `AGENTS.md` は起動のたびに書き出され、入っているバージョンと中身がそろう。自分のメモは `AGENTS.local.md` に書く
- エージェントは同梱の mod を複製してから直し、`herdr-app check` が通るまで終わらせない
- ギャラリーの mod は1行で入るが、レビューされていない。ネットワークとコマンドの中身は入れる前に読む
- 公開は GitHub の公開リポジトリにトピック `herdr-mod` を付けるだけ。`RECIPE.md` は別のエージェント向けの指示書として書く

前の2本で手で書いていたときは、型定義を grep する時間がかなり長かったです。次に何か足したくなったら、まずは頼み方から考えてみようと思います。

ここまで読んでいただきありがとうございます。herdr のほかの記事もシリーズにまとめているので、よければ見ていってください。

## 参考リンク

- [herdr 公式サイト](<https://herdr.dev/>)
- [Guide（herdr.dev）](<https://herdr.dev/guide/>)
- [ギャラリー（mods）](<https://herdr.dev/gallery/?type=mods>)
- [エージェントが読む AGENTS.md（GitHub）](<https://github.com/herdrdev/herdr-app/blob/master/defaults/AGENTS.md>)
- [Herdr Desktop App layouts and mods（Bitdoze、11月8日時点の件数の出典）](<https://www.bitdoze.com/herdr-app-layouts-mods/>)
- [herdr app の mod で Files パネルを拡張する（シリーズ2本目）](<https://kt-tech.blog/blogs/herdr-app-mod-file-preview>)
- [herdr app のサイドバーを作り替える（シリーズ3本目）](<https://kt-tech.blog/blogs/herdr-app-sidebar-customize>)
