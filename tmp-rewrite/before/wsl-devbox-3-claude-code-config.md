# 自宅のWindowsを開発機にする その3: Claude Codeの設定とメモリを引っ越す

- URL: https://kt-tech.blog/blogs/wsl-devbox-3-claude-code-config
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-09-23
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Claude Code, WSL2, MCP, tmux

## この記事でわかること

- 移すべきものと移してはいけないものの整理
- プロジェクトのメモリはパスをエンコードしたフォルダ名なので付け替えが要る
- settings.json は jq でマージし、Mac専用のhookは捨てる
- direnvでディレクトリごとにClaudeのアカウントを切り替える

## 前提

その2の状態（コードは ~/dev に移植済み、desktop の Claude Code はログイン済み）

> この記事は「自宅のWindowsを開発機にする」連載のその3です。その2でコードとツールを移したので、今回は Claude Code 側を引っ越していきます。

## なぜ設定まで移すのか

Claude Code 自体はデスクトップにも入っていてログインも済んでたんですが、それだけだと「まっさらな Claude」なんですよね。Mac で育ててきたグローバルの `CLAUDE.md`、自作の skill、プラグイン、それと何よりプロジェクトごとのメモリがないと、同じ説明をまた一からすることになります(それはさすがにしんどい)

あと自分の場合、個人用と仕事用で Claude のアカウントを分けていて、Mac では業務委託先Aのフォルダに入ったときだけ `CLAUDE_CONFIG_DIR` を切り替えてます。なのでこれも移さないといけません。

## 移すもの・移さないもの

`~/.claude` を丸ごとコピーしたくなるんですが、これはやめておいたほうがいいです。

<strong>移すもの</strong>

- `CLAUDE.md`（グローバルの指示）、`statusline.sh`、`scripts/`
- `skills/` の自作 skill（`claude.ai` から同期される `synced` は除く）
- `settings.json` の中身（マージする。後述）
- `projects/*/memory`（プロジェクトごとのメモリ）

<strong>移さないもの</strong>

- 認証情報や端末の識別子（`.credentials.json`、`~/.claude.json` のアカウント情報など）。丸ごと持っていくと端末の区別がおかしくなります
- 会話ログや履歴、キャッシュ類。`/resume` も元のディレクトリに紐づくので効きません（ただ Orca から過去の会話を見たい場合は話が別で、結局あとから移しました...その5で書いてます）
- プラグインのキャッシュ。プラグインは `claude plugin install` で入れ直す
- Mac 専用のもの（Chrome 拡張のネイティブホストなど）

## メモリはフォルダ名の付け替えが要る

今回一番気を使ったのがここです。プロジェクトのメモリは `~/.claude/projects/<エンコードしたパス>/memory/` に入っていて、フォルダ名は作業ディレクトリの絶対パスの `/` や `.`、`_` を `-` にしたものなんですよね。

```text
Mac:     -Users-<ユーザー>-Desktop-private-my-project
desktop: -home-koki-dev-private-my-project
```

なので、コピーするときに `-Users-<ユーザー>-Desktop-` を `-home-koki-dev-` に置き換えておかないと、移したのに読まれないという悲しい状態になります。

で、ここで地味にハマったのが、<strong>フォルダ名が </strong><strong>`-`</strong><strong> で始まる</strong>ことです。ループの中で `ls "$d/memory"` と書いたら、`ls` がオプションと勘違いして全部エラーになり、件数が空になって「1件もコピーされていない」という結果に...一瞬焦りました。`ls -- "./$d/memory"` のように `./` を付けるか `--` を挟めば大丈夫です。

```bash
for d in ./-Users-<ユーザー>-Desktop-*; do
  d=${d#./}
  [ -d "./$d/memory" ] || continue
  new="-home-koki-dev-${d#-Users-<ユーザー>-Desktop-}"
  rsync -a --mkpath "./$d/memory/" "desktop:.claude/projects/$new/memory/"
done
```

移したあとは、メモリの本文に書かれた Mac のパスも `sed` で `~/dev/...` に置き換えました。ただ「Mac での運用そのもの」を書いたメモリ（osascript の使い方とか）は置き換えると嘘になっちゃうので、そこは除外してます。

ついでに、アカウントを分ける前に個人アカウント側に溜まっていた仕事のメモリ（90件くらい）も、仕事用アカウント側にまとめました。索引の `MEMORY.md` だけは両方にあるので、重複しない行だけ追記する形でマージしてます。

## settings.json は jq でマージする

デスクトップ側の `settings.json` には、herdr が入れた SessionStart の hook がもう入っていました。Mac のもので上書きするとこれが消えちゃうので、Mac 側から `hooks` を抜いてから深いマージをしました。

```bash
# Mac 側: hooks を捨てて、autoMode の説明に書いたパスだけ置き換える
jq 'del(.hooks) | .autoMode.environment |= map(gsub("~/Desktop/";"~/dev/"))' ~/.claude/settings.json > p.json
# desktop 側: 既存 * Mac側 でマージ
jq -s '.[0] * .[1]' ~/.claude/settings.json /tmp/p.json > /tmp/m.json && mv /tmp/m.json ~/.claude/settings.json
```

Mac の hook には `afplay` で音を鳴らすものがあったんですが、Linux にはないので捨ててます。他にも Mac 前提のところが意外とちょこちょこあって、

- tmux 操作用のヘルパーが `md5` を使っていた → Linux では `md5sum`
- skill の中に `/Users/...` の絶対パスが直書きされていた
- グローバルの `CLAUDE.md` に「このマシン（macOS）」と書いてあった

といった感じです。`CLAUDE.md` は冒頭に「これは Mac から移植したもので、Mac の `~/Desktop/X` はここでは `~/dev/X`」と一文足しておきました。これがあるだけで Claude が勝手に読み替えてくれるので、割と便利です。

プラグインは `enabledPlugins` に入っているものを順に `claude plugin install` して終わりでした。MCP は `~/.claude.json` をコピーせずに、`claude mcp add` で作り直してます。

## アカウントの切替は direnv で

Mac では zsh の `chpwd` フックで切り替えてたんですが、WSL 側は bash なので direnv にしました。仕事用フォルダの直下に1枚置くだけで、配下の全リポジトリで効きます。

```bash
# ~/dev/Job/<業務委託先A>/.envrc
export CLAUDE_CONFIG_DIR="$HOME/.claude-<仕事用>"
```

注意が必要なのが、スマホ連携用に常駐させている Remote Control のラッパーです。これは「`~/dev` の直下のフォルダ名」でアカウントを決める作りだったので、フォルダ構成を Mac と同じ `~/dev/Job/<会社>` に変えたとたん、`Job` という存在しないアカウントを探しに行く状態になってました。笑 systemd から動くので direnv は効かないんですよね。なので判定を `case "$rel" in Job/<業務委託先A>|Job/<業務委託先A>/*)` に書き換えて、systemd のユニットの PATH には mise の shims も足しました（Node を使う MCP が動かないので）。

## まとめ

- `~/.claude` は丸ごとコピーしない。設定・skill・メモリだけ選んで移す
- メモリの置き場はパス依存なので、フォルダ名を付け替える（先頭の `-` に注意）
- `settings.json` は jq でマージして、移植先の hook を残す
- アカウント切替はシェルと systemd の両方で効くようにしておく

次回（その4）は、Windows に Orca を入れて WSL のリポジトリを扱ってみた話を書こうと思います。
