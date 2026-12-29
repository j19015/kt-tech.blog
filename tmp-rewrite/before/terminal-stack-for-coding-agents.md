# 【設定・環境構築】Ghostty・tmux・herdr・cmux をどう積むか — ターミナルを層で考える

- URL: https://kt-tech.blog/blogs/terminal-stack-for-coding-agents
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-08-15
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Claude Code, tmux, Ghostty, Terminal, macOS

## この記事でわかること

- Ghostty・tmux・herdr・cmux は競合ではなく積み木で、排他関係は2組だけだということ
- タブも分割も持つ Ghostty に、それでもマルチプレクサを乗せる理由（足りないのは3つ）
- 4つの構成それぞれの使いどころと、SSH 先で選択肢が一気に絞られること
- Claude Code を herdr の中で起動する意味（HERDR_ENV=1）と、実際の画面構成

## 前提

Claude Code を日常的に使っていること。前の記事「どの層で戦っているか」を読んでいると繋がりますが、本記事単体でも読めます。

前の記事で [tmux・herdr・cmux がどの層で戦っているか](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>) を整理したんですが、実際に使い始めると次の問題が出てきます。<strong>「で、どう組むの？」</strong>です。

しかもここに Ghostty が入ってくると、さらにややこしくなります。Ghostty はタブもペイン分割も持ってるので、「じゃあマルチプレクサいらなくない？」となるんですよね。

結論から言うと、<strong>この4つは競合じゃなくて積み木</strong>です。しかも排他関係は2組しかありません。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - 4つの排他関係をはっきりさせて、組み合わせを数えられる状態にする
> - タブも分割も持つ Ghostty に、それでもマルチプレクサを乗せる理由をはっきりさせる
> - 自分の使い方に合う構成を選ぶ
> - Claude Code をどこで起動するべきかまで落とす

## 排他関係は2組だけ

4つを並べて悩むとき、実は選択肢はそこまで多くないです。というのも、層が違うもの同士は<strong>一緒に使える</strong>からです。

- <strong>Ghostty ↔ cmux</strong> は同じ層（ターミナルエミュレータ）なので<strong>両立しない</strong>
- <strong>tmux ↔ herdr</strong> も同じ層（マルチプレクサ）なので<strong>両立しない</strong>
- それ以外の組み合わせは全部成立する

なので「エミュレータをどっちにするか」と「マルチプレクサを乗せるか、乗せるならどっちか」を別々に決めればいいだけです。4つを同じ土俵で比べようとするから混乱するんですよね。

ちなみに cmux は Ghostty の描画エンジン（libghostty）を内蔵してます。<strong>cmux を選んでも Ghostty の描画は使ってる</strong>ことになるので、捨てるのは設定と macOS アプリとしての体験のほうです。

## Ghostty だけだと何が足りないのか

ここが一番迷いやすいところです。Ghostty はタブもペイン分割もネイティブに持ってます。画面を分けたいだけなら、正直それで十分です。

足りないのは下記の3つだけです。

> 図: Ghostty はタブも分割も持っているので、見た目の用途ではマルチプレクサが要らない。足りないのは「閉じても生き残ること」と「外から操作できること」の2つで、tmux と herdr はここを埋めるために乗せる。（図は記事ページで表示しています）

1つ目の<strong>永続化</strong>は昔からある理由です。SSH が切れても、ウィンドウを閉じても中のプロセスが生き残ります。

2つ目の<strong>外からの操作</strong>が、AI エージェントを使うようになって一気に大事になった部分です。Claude Code の Bash ツールは対話的なプロンプトを扱えないんですが、マルチプレクサを挟むと<strong>エージェントが「画面を見て、キーを打つ」ことができるようになります</strong>。REPL とか `ssh` とか、認可コードの貼り付け待ちとか。こういうのを人間が代わりに打たなくてよくなります。これはかなり嬉しい。

3つ目の<strong>状態監視</strong>は herdr ならではの機能で、複数のエージェントを並行で回すときに効いてきます。

<strong>この3つがどれも要らないなら、Ghostty 単体で終わりでいい</strong>と思います。余計な層を挟むとキーバインドが二重になって、面倒が増えるだけなので。

## 4つの構成と、それぞれの使いどころ

| 構成 | 向いている人 | 制約 |
| --- | --- | --- |
| Ghostty 単体 | エージェントを1つしか回さず、SSH もしない | 閉じたら中身も死ぬ |
| Ghostty + tmux | SSH 先や Linux でも同じ操作をしたい | エージェント状態は自分で作ることになる |
| Ghostty + herdr | 複数エージェントの状態を見たい。ターミナルは今のまま | まだ v0.8 系 |
| cmux | macOS で自分がエージェントを捌く体験を良くしたい | macOS 専用。&lt;strong&gt;SSH 先では使えない&lt;/strong&gt; |

実際には、<strong>SSH を使うかどうかで一気に絞られます</strong>。リモートのサーバーで作業するなら cmux はこの時点で外れて、tmux か herdr の二択になります。

逆に macOS で完結していて、自分が複数エージェントを目で見て捌きたいなら cmux が強いです。縦タブ・通知・埋め込みブラウザが標準装備で、設定ファイルもプレフィックスキーも要りません。

## 実際に積む

自分の手元では <strong>Ghostty + herdr</strong> にしました。下記のような形です。

> 図: Ghostty はウィンドウを描くだけで、中身は herdr が持つ。Claude Code を herdr のペイン内で起動すると HERDR_ENV=1 が入り、エージェント自身が隣のペインを作って開発サーバーを走らせたり、その出力を読んだりできるようになる。（図は記事ページで表示しています）

ポイントは <strong>Claude Code を herdr のペインの中で起動する</strong>ことです。

```bash
# これまで
$ claude

# これから
$ herdr
  └─ (herdr のペイン内で) $ claude
```

herdr は管理下のペインに `HERDR_ENV=1` と `HERDR_PANE_ID` を入れてくれます。herdr の agent skill はこれを見ていて、<strong>エージェント自身が自分の居場所をわかってるときだけ有効になります</strong>。CLI 自体は外からでも叩けるんですが、skill には「外から操作するな」とはっきり書いてあります。ユーザーがフォーカスしてるセッションを、エージェントが勝手に触らないようにするためみたいです。

導入は Homebrew だけで終わります。

```bash
brew install herdr
brew services start herdr          # 常駐サーバーとして起動
herdr integration install claude   # Claude Code 連携フック
herdr --skill > ~/.claude/skills/herdr/SKILL.md   # agent skill を配置
```

`integration install` は `~/.claude/settings.json` に `SessionStart` フックを追記します。自分の環境だと既存のフックは壊れませんでしたが、心配なら先にバックアップを取って差分を見ておくといいと思います。

## あえて tmux も残している

herdr を入れたあとも tmux は残してます。<strong>SSH 先に herdr は入ってない</strong>からです。

手元の Claude Code には、下記の使い分けを覚えさせてます。

| 状況 | 使うもの |
| --- | --- |
| 手元（macOS・herdr 常駐中） | herdr を優先 |
| SSH 先・Linux・herdr が無い環境 | tmux |

同じ層のツールなので、同時に使うんじゃなくて<strong>環境で切り替える</strong>という使い方です。ちなみに herdr は tmux っぽいキーバインド（`Ctrl-b` プレフィックス）をそのまま引き継いでるので、手が覚えてる操作はそのまま使えます。地味にありがたい。

## 運用の勘所

### Ghostty は設定なしでもいい

手元の Ghostty（1.3.0）は <strong>`config`</strong><strong> ファイルなしのデフォルト運用</strong>です。マルチプレクサを乗せるなら、タブや分割の設定を詰めても下の層と役割がかぶるだけなので、あまり作り込む必要はないかなと思ってます。

### 秘匿情報はエージェントに打たせない

これは構成に関係なく共通です。パスワード・API キー・2FA コード・秘密鍵をエージェントに打たせると<strong>会話ログに残ります</strong>。その場面になったら一旦手を止めさせて、自分でペインにアタッチして入力して、そのあとを読ませて再開させるのが安全です。

マルチプレクサを挟むとエージェントが何でも打てるようになるので、ここだけはちゃんと線を引いておいたほうがいいです。

### 後始末

セッションはターミナルを閉じても生き残ります。それが利点なんですが、放置すると実行中のプロセスが気づかないうちに残ってたりします。作業が終わったら片付けるようにしておきましょう。

## 落とし穴

実際に組んで踏んだものを、短めにだけ書いておきます。詳しくは[前の記事](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>)に書いています。

- <strong>herdr の </strong><strong>`wait-output`</strong><strong> は自己マッチする</strong>。`pane run` はコマンド文字列をペインに打ち込むので、待ち受ける語がコマンドに含まれていると実行前のエコーに当たって即座に返ります（実測 0.08 秒）。出力にしか出てこない値で待つのがいいです
- <strong>tmux の </strong><strong>`capture-pane`</strong><strong> は末尾が空行で埋まる</strong>。`| tail` だと何も見えない
- <strong>Ghostty + tmux では画像のインライン表示が効かなくなることがある</strong>。スクショ確認が多い作業なら素の端末のほうが快適です

## まとめ

- 4つは競合ではなく積み木。<strong>排他なのは Ghostty↔cmux と tmux↔herdr の2組だけ</strong>
- Ghostty に足りないのは「永続化」「外からの操作」「状態監視」の3つだけ。<strong>どれも要らなければ単体でいい</strong>
- SSH を使うなら cmux は外れる。ここで大きく分かれる
- Claude Code に代行させたいなら、<strong>マルチプレクサの中で起動する</strong>のが前提

## 参考リンク

- [Ghostty](<https://ghostty.org/>)
- [herdr 公式サイト](<https://herdr.dev/>)
- [manaflow-ai/cmux（GitHub）](<https://github.com/manaflow-ai/cmux>)
- [tmux（GitHub）](<https://github.com/tmux/tmux>)
