# 【設定・環境構築】tmux + Ghostty + Claude Code で作る最強のターミナル開発環境

- URL: https://kt-tech.blog/blogs/tmux-ghostty-claude-code-setup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-05-01
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: tmux, Ghostty, Terminal, Claude Code

## この記事でわかること

- Ghostty 単体では得られない「セッション永続化」のために tmux を重ねる理由
- Session / Window / Pane の 3 概念と、最小限覚えるキーバインド
- 体感が変わる .tmux.conf のミニマム設定と、TPM での永続化
- Ghostty で tmux を使うときに必要な 3 つの設定（true color / 拡張キー / passthrough）
- Claude Code を tmux 配下で回すときのペイン構成と、危険操作を分ける考え方

## 前提

macOS（Linux でもほぼ同じ手順）、Homebrew、Ghostty インストール済み。ターミナルの基本操作ができれば十分です。

> **ポイント**
>
> <strong>この記事の概要</strong>
>
> tmux と Ghostty を組み合わせて、Claude Code みたいな CLI ツールを快適に動かせるターミナル環境を作るまでの話です。インストールから .tmux.conf のカスタマイズ、TPM のプラグイン、Ghostty ならではの設定、Claude Code をどう回すかまで、順番にまとめていきます。

## はじめに

Ghostty は HashiCorp 創業者の Mitchell Hashimoto さんが作っている高速なターミナルエミュレータで、2024 年末の 1.0 リリースから、macOS / Linux で iTerm2 や `Terminal.app` の代わりとして一気に広まってきてます。一方の tmux はターミナルマルチプレクサの定番で、画面分割・セッションの永続化・detach/attach あたりが売りです。

Ghostty 単体でもタブや分割はできるんですが、<strong>「ターミナルを閉じてもセッションが死なない」「SSH が切れても平気」「同じセッションに別マシンから繋ぎ直せる」</strong> あたりは tmux にしかないんですよね。Claude Code みたいに長時間動かしっぱなしにする CLI エージェントを使うなら、この永続化は正直ほぼ必須かなと思います。

この記事では Ghostty + tmux + Claude Code の 3 層構成を、ゼロから作る手順をまとめておきます。

---

## 1. tmux とは何か

tmux (terminal multiplexer) は、1 つのターミナルウィンドウの中に独立した仮想ターミナルをいくつも持てるツールです。役割で分けると下記の 3 層になります。

| <strong>レイヤー</strong> | <strong>役割</strong> | <strong>例</strong> |
| --- | --- | --- |
| ターミナルエミュレータ | 描画・ウィンドウ管理 | Ghostty / iTerm2 / Alacritty |
| マルチプレクサ | セッション・ペイン・永続化 | <strong>tmux</strong> / zellij / screen |
| シェル / CLI | コマンド実行 | zsh / fish / claude |

tmux で嬉しいのは、ざっくり下記の 3 つです。

1. <strong>画面分割</strong>: 1 ウィンドウ内に複数のシェルを並べられる
1. <strong>セッション永続化</strong>: ターミナルを閉じても・SSH が切れてもプロセスが死なない
1. <strong>detach / attach</strong>: 同じセッションに別マシンから繋ぎ直せる

Ghostty にもタブやペイン分割はあるんですが、<strong>永続化と detach は tmux にしかありません</strong>。両方組み合わせる一番の理由はここです。

## 2. インストール

macOS なら Homebrew で一発です。

```bash
brew install tmux
tmux -V    # → tmux 3.6 などが表示されれば OK
```

バージョンが出れば準備 OK です。設定ファイルもプラグインもなしで、とりあえずすぐ起動できます。

```bash
tmux       # 起動
exit       # 終了 (またはセッション内のシェルを全部閉じる)
```

## 3. 必須の 3 概念: Session / Window / Pane

tmux を使うなら、まず <strong>Session / Window / Pane</strong> の階層だけは押さえておきたいです。

```text
Session (作業プロジェクト単位)
 ├─ Window 1 ("editor" — タブみたいなもの)
 │   ├─ Pane (左: nvim)
 │   └─ Pane (右: shell)
 ├─ Window 2 ("logs")
 │   └─ Pane (docker compose logs -f)
 └─ Window 3 ("git")
```

それぞれの役割はこんな感じです。

- <strong>Session</strong>: プロジェクト 1 個 = セッション 1 個が基本。`tmux ls` で一覧表示
- <strong>Window</strong>: ブラウザのタブ的存在。役割ごとに切り分ける (editor, logs, git, など)
- <strong>Pane</strong>: ウィンドウを縦横に分割した個々のシェル

迷ったら <strong>「Session = プロジェクト / Window = 役割 / Pane = 並べたいもの」</strong> くらいで考えておけば大体大丈夫です。

## 4. 最低限覚える操作

tmux の操作は <strong>prefix キー → コマンドキー</strong> の 2 段押しが基本です。デフォルトの prefix は `Ctrl+b` です。

### 4.1 セッション操作

| <strong>操作</strong> | <strong>コマンド</strong> |
| --- | --- |
| 新規セッション (名前付き) | `tmux new -s work` |
| セッション一覧 | `tmux ls` |
| 再接続 | `tmux attach -t work` |
| detach (裏に回す) | `Ctrl+b` → `d` |
| セッション切替 (中から) | `Ctrl+b` → `s` |

### 4.2 ウィンドウ操作 (タブ的)

| <strong>操作</strong> | <strong>キー</strong> |
| --- | --- |
| 新規ウィンドウ | `Ctrl+b` → `c` |
| 次/前のウィンドウ | `Ctrl+b` → `n` / `p` |
| 番号で直接ジャンプ | `Ctrl+b` → `0`〜`9` |
| 名前変更 | `Ctrl+b` → `,` |
| ウィンドウ一覧から選択 | `Ctrl+b` → `w` |

### 4.3 ペイン操作 (分割)

| <strong>操作</strong> | <strong>キー</strong> |
| --- | --- |
| 縦分割 (上下) | `Ctrl+b` → `"` |
| ペイン最大化トグル | `Ctrl+b` → `z` |
| ペイン入替 | `Ctrl+b` → `{` / `}` |

### 4.4 コピーモード (スクロール・コピー)

| <strong>操作</strong> | <strong>キー</strong> |
| --- | --- |
| コピーモード開始 | `Ctrl+b` → `[` |
| 終了 | `q` |
| 選択開始 (vi モード) | `v` (要設定) |
| コピー | `y` (要設定) または `Enter` |
| ペースト | `Ctrl+b` → `]` |

> **注意**
>
> `Ctrl+b` → `?` で全キーバインドの一覧が出ます。迷ったらとりあえずこれを見ればいいです。

## 5. 実践的なワークフロー

### 5.1 開発の定番 3 ペイン構成

```text
┌──────────────────┬──────────────────┐
│                  │  docker logs -f  │
│   editor (nvim)  ├──────────────────┤
│                  │  shell (test 用) │
└──────────────────┴──────────────────┘
```

左にエディタ、右上にログの tail、右下に検証用のシェルを置く形です。立ち上げる手順は下記です。

```bash
tmux new -s myproject
cd ~/projects/myrepo
nvim .
# Ctrl+b %    # 横分割 → 右側に shell
# Ctrl+b "    # その shell を縦分割 → 上下に
# Ctrl+b ↑   # 右上に移動
docker compose logs -f api
# Ctrl+b ↓   # 右下に移動 → 自由にコマンド検証
```

### 5.2 detach して放置するパターン

時間のかかるジョブ (build, migration, AI エージェントの自動実行とか) を流したら、一旦ターミナルから離れて他の作業に移れます。地味に便利です。

```bash
# 中で Ctrl+b d を押す → detach (バックグラウンドに回る、プロセスは生き続ける)
tmux ls                # 状態確認
tmux attach -t myproject  # 戻る
```

### 5.3 SSH 先での tmux

リモートで作業するなら必須だと思います。SSH が切れても作業が死にません。

```bash
ssh dev-server
tmux new -s deploy    # 初回
# 作業を進める。ネットが切れても問題なし
# 再ログイン後:
tmux attach -t deploy
```

### 5.4 タスクごとにセッションを切る

いくつかの作業を並行するときは、セッションを分けておくのがおすすめです。

```bash
tmux new -s pr-review    # PR レビュー対応
tmux new -s research     # 別機能の調査
tmux new -s bugfix       # バグ調査
```

`Ctrl+b s` でセッション間をスイッチできます。

## 6. .tmux.conf カスタマイズ入門

`~/.tmux.conf` をちょっと整えるだけで一気に快適になります。<strong>まずは最小構成で、慣れてきたら足していく</strong> くらいでいいと思います。

### 6.1 ミニマム版 (これだけでも結構変わる)

```javascript
# 1. prefix を Ctrl-b → Ctrl-a に変更 (押しやすい位置)
unbind C-b
set-option -g prefix C-a
bind-key C-a send-prefix

# 2. マウス操作を有効化 (クリック・スクロール・リサイズ)
set -g mouse on

# 3. 分割キーを直感的に (| と -)
unbind '"'
unbind %
bind | split-window -h -c "#{pane_current_path}"
bind - split-window -v -c "#{pane_current_path}"

# 4. ウィンドウ番号を 1 から始める
set -g base-index 1
setw -g pane-base-index 1

# 5. 設定リロードをショートカット化
bind r source-file ~/.tmux.conf \; display "Reloaded!"

# 6. スクロールバックを増やす (長い出力を遡れる)
set -g history-limit 50000

# 7. ESC キーの遅延を削除 (Vim/Neovim 用)
set -sg escape-time 0
```

設定の反映は、tmux の中なら `Ctrl+a r`、外からなら `tmux source-file ~/.tmux.conf` でできます。

### 6.2 Vim ライクなペイン移動

矢印キーよりも `hjkl` を使った方が手の移動が少なくて楽です。

```javascript
# hjkl でペイン移動
bind h select-pane -L
bind j select-pane -D
bind k select-pane -U
bind l select-pane -R

# Shift+hjkl でペインリサイズ
bind -r H resize-pane -L 5
bind -r J resize-pane -D 5
bind -r K resize-pane -U 5
bind -r L resize-pane -R 5
```

### 6.3 コピーモードを vi 式に + macOS クリップボード連携

選択 → `y` でそのままシステムのクリップボードにコピーされるようにしておくと、かなり便利です。

```javascript
setw -g mode-keys vi
bind-key -T copy-mode-vi v send-keys -X begin-selection
bind-key -T copy-mode-vi y send-keys -X copy-pipe-no-clear "pbcopy"
```

これで `Ctrl+a [` でコピーモードに入り、`v` で選択開始、`y` でクリップボードに入ります。

### 6.4 ステータスバー (最小カスタム)

個人的には上に置くと視線の移動が少なくて好きです。

```javascript
set -g status-position top
set -g status-style bg=black,fg=white
set -g status-left "[#S] "
set -g status-right "%Y-%m-%d %H:%M "
set -g status-interval 5
```

## 7. プラグイン: TPM で導入する

tmux のプラグインは <strong>TPM (Tmux Plugin Manager)</strong> で管理するのが定番です。

### 7.1 TPM インストール

まずはリポジトリを clone します。

```bash
git clone https://github.com/tmux-plugins/tpm ~/.tmux/plugins/tpm
```

次に `~/.tmux.conf` の <strong>末尾</strong> に下記を足します。

```javascript
# プラグインリスト
set -g @plugin 'tmux-plugins/tpm'
set -g @plugin 'tmux-plugins/tmux-sensible'      # 妥当なデフォルト集
set -g @plugin 'tmux-plugins/tmux-resurrect'     # セッション保存/復元
set -g @plugin 'tmux-plugins/tmux-continuum'     # resurrect の自動化
set -g @plugin 'christoomey/vim-tmux-navigator'  # Vim とペイン移動を統合
set -g @plugin 'catppuccin/tmux'                 # 見た目テーマ

# tmux-continuum 自動復元
set -g @continuum-restore 'on'
set -g @continuum-save-interval '15'

# これは必ず最後に書く
run '~/.tmux/plugins/tpm/tpm'
```

設定後、`Ctrl+a I` (大文字) でプラグインをまとめてインストールします。これで永続化と見た目が一気に整います！

### 7.2 重要プラグインの効能

| <strong>プラグイン</strong> | <strong>効果</strong> |
| --- | --- |
| tmux-sensible | 「皆これ入れときゃ良いよね」のデフォルト集。最初に入れる |
| tmux-resurrect | `Ctrl+a Ctrl+s` で保存 / `Ctrl+a Ctrl+r` で復元。マシン再起動を超えて生き残る |
| tmux-continuum | resurrect を 15 分ごとに自動実行 + 起動時に自動復元 |
| vim-tmux-navigator | Neovim 内のウィンドウと tmux ペインを `Ctrl+h/j/k/l` でシームレスに移動 |
| catppuccin/tmux | ステータスバーをモダンに。Ghostty の catppuccin テーマと揃えると統一感が出る |

### 7.3 「Oh My Tmux!」という選択肢

設定をゼロから書くのが面倒なら、[gpakosz/.tmux](<https://github.com/gpakosz/.tmux>) (通称 <em>Oh My Tmux!</em>) っていう設定一式を使う手もあります。

```bash
cd ~ && git clone https://github.com/gpakosz/.tmux.git
ln -s -f .tmux/.tmux.conf
cp .tmux/.tmux.conf.local .
```

カスタマイズは `.tmux.conf.local` だけ触っていれば本体は壊れない作りなので、初めての方にはこれが一番手っ取り早いと思います。

## 8. Ghostty との連携で押さえる 3 点

Ghostty で tmux を使うと、デフォルトのままだと地味に困ることがあります。下記を `.tmux.conf` に足しておくと安心です。

### 8.1 True Color (24bit カラー)

Ghostty は RGB のフルカラーに対応してるんですが、tmux 側で許可しておかないとテーマの色がくすみます。

```javascript
set -g default-terminal "tmux-256color"
set -ga terminal-overrides ",xterm-256color:RGB"
set -ga terminal-overrides ",xterm-ghostty:RGB"
```

### 8.2 拡張キーボードプロトコル (CSI-u / kitty keyboard)

Ghostty は `Ctrl+Shift+...` 系の細かいキー入力を区別できる拡張プロトコルを使います。tmux 側に教えておかないと文字化けして表示されます。

```javascript
set -g extended-keys on
set -as terminal-features 'xterm*:extkeys'
```

### 8.3 画像パススルー (sixel / kitty graphics)

tmux の中で画像を表示するツール (lazygit など一部) を使うなら有効にしておきます。

```javascript
set -g allow-passthrough on
```

> **重要**
>
> 信頼できない SSH 先では `allow-passthrough` は off にしておいた方が安全です。任意のエスケープシーケンスが通っちゃうので。

### 8.4 Ghostty 起動時に tmux を自動 attach

`~/.config/ghostty/config` に下記を書いておくと、Ghostty を開いた瞬間に tmux のセッションに入れます。

```javascript
command = /bin/zsh -l -c "tmux attach -t main || tmux new -s main"
```

これで「Ghostty を開く = main セッションに戻る」になります。tmux-continuum と組み合わせれば、再起動したあとも全ペインが戻ってきます。これはかなり嬉しい。

## 9. Claude Code との組み合わせ

ここからが本題です。tmux + Ghostty の上で Claude Code をどう回すかの話です。

### 9.1 基本パターン

```bash
tmux new -s claude-myproject
cd ~/projects/myrepo
claude
```

これだけで下記ができるようになります。

- ターミナル閉じても会話継続
- `/loop` や background agent が detach 中も走り続ける
- 別マシンから `tmux attach` で同じ会話に再接続できる

### 9.2 推奨ペイン構成

```text
┌──────────────────┬──────────────────┐
│                  │  docker logs -f  │
│   claude         ├──────────────────┤
│                  │  検証用 shell    │
└──────────────────┴──────────────────┘
```

左で claude にコードを書かせて、右で自分の手で動作を確認します。<strong>Claude が書いたコードは、並行して自分の目でも確かめる</strong> のが大事だと思ってます。

### 9.3 並列タスクは別セッションで

Claude を何個も走らせるなら、タスクごとに tmux の session を分けます。

```bash
tmux new -s claude-pr-review
tmux new -s claude-bugfix
tmux new -s claude-research
```

`git worktree add` と組み合わせればブランチも分かれるので、事故りにくいです。

```bash
git worktree add ../myrepo-pr-review origin/feature/xyz
tmux new -s claude-pr-review -c ../myrepo-pr-review
```

### 9.4 危険操作は claude のペインの外で

`terraform apply` / `git push --force` / `rm -rf` みたいな取り返しのつかない操作は、<strong>必ず別のペインで自分の手で叩きます</strong>。AI エージェントに権限を持たせすぎない、という考え方の延長で、tmux でペインを物理的に分けておくのをもう 1 段のガードにするイメージです。

## 10. つまずきポイント FAQ

### Q. prefix を押すのが面倒

`Ctrl+b` を `Ctrl+a` か `Ctrl+Space` に変えちゃいましょう。ついでに OS 側で Caps Lock を Ctrl にしておくとめちゃくちゃ楽になります。

### Q. macOS の Cmd+K で画面クリアしたら tmux のスクロールバックも消えた

tmux のスクロールバックは独立しています。`Ctrl+a [` でコピーモードに入ってから遡るか、`clear-history` で明示的に消してください。

### Q. ペインの中の Vim が色化けする

true color の設定漏れです。8.1 の `terminal-overrides` を入れれば直ります。

### Q. Ghostty のタブと tmux のウィンドウ、どっちを使えば?

<strong>基本は tmux のウィンドウ</strong>でいいと思います。Ghostty のタブは「全然別の作業 (個人の dotfiles をいじるとか)」用にしておくと、ぶつからなくて済みます。

### Q. tmux ネスト (tmux の中で tmux) したい

内側の prefix を `Ctrl+a a` みたいに 2 度押しにしておけば共存できます。SSH 先で tmux を使うときによくなるやつです。

### Q. なんか変な状態になった

`tmux kill-server` で全セッション破棄、`tmux kill-session -t name` で特定のセッションだけ消せます。困ったら一旦リセットするのが早いです。

## Tips / ベストプラクティス

> **Tips**
>
> <strong>実際に使っていて効くところ</strong>
>
> - <strong>prefix キーは早めに変える</strong>: デフォルトの `Ctrl+b` は左手の小指がしんどいです。`Ctrl+a` に慣れるともう戻れません
> - <strong>resurrect + continuum は最初から入れておく</strong>: マシンの再起動や OS アップデートで作業が飛ぶのがかなり減ります
> - <strong>セッション名は具体的に</strong>: `work` ではなく `claude-pr-494` みたいに、何の作業か分かる名前にしておくと後で迷いません
> - <strong>mouse on は気にせず使っていい</strong>: 「キーボードだけで操作しないとダメ」みたいなのは気にしなくていいと思います。マウスでペインを選んだりスクロールしたりするのは普通に効率いいです
> - <strong>「Ghostty タブ = 完全別作業 / tmux Window = 同じプロジェクトの役割分け」で分ける</strong>: 階層がぶつからないので混乱しません
> - <strong>危ないコマンドは AI のペインの外で</strong>: AI とペインを物理的に分けておくと、うっかり実行されるのを見た目でも防げます

## 学習ロードマップ

いきなり全部覚えなくて大丈夫です。少しずつ足していくのが現実的かなと思います。

1. <strong>Day 1</strong>: `brew install` → `tmux new` → `Ctrl+b %` `Ctrl+b "` `Ctrl+b 矢印` `Ctrl+b d` `tmux attach`。正直これだけで価値の 80% は取れます
1. <strong>Day 2-3</strong>: `~/.tmux.conf` に prefix 変更・マウス・分割キーだけ書く
1. <strong>Week 1</strong>: TPM + tmux-resurrect + continuum で永続化する
1. <strong>Week 2</strong>: catppuccin / vim-tmux-navigator などで見た目と連携まわりを整える
1. <strong>Week 3+</strong>: Ghostty `command =` で自動 attach。Claude Code を tmux の中で回す流れを固める

## 参考リンク

### 公式・一次情報

- [tmux/tmux Wiki — Getting Started](<https://github.com/tmux/tmux/wiki/Getting-Started>)
- [tmux/tmux Wiki — Installing](<https://github.com/tmux/tmux/wiki/Installing>)
- [tmux Homebrew Formulae](<https://formulae.brew.sh/formula/tmux>)

### 設定・カスタマイズ

- [Ham Vocke — A Guide to Customizing Your tmux.conf](<https://hamvocke.com/blog/a-guide-to-customizing-your-tmux-conf/>)
- [gpakosz/.tmux (Oh My Tmux!)](<https://github.com/gpakosz/.tmux>)
- [Built In — tmux Config Guide](<https://builtin.com/articles/tmux-config>)

### プラグイン

- [tmux-plugins/tpm](<https://github.com/tmux-plugins/tpm>)
- [tmux-plugins/tmux-resurrect](<https://github.com/tmux-plugins/tmux-resurrect>)
- [tmux-plugins/tmux-continuum](<https://github.com/tmux-plugins/tmux-continuum>)
- [rothgar/awesome-tmux](<https://github.com/rothgar/awesome-tmux>)

### Ghostty 連携

- [Mansoor Barri — Tmux &amp; Ghostty](<https://mansoorbarri.com/tmux-ghostty/>)
- [SubDepthTech — Tmux + Ghostty Workflow](<https://subdepthtech.com/posts/tmux-ghostty-terminal-workflow/>)
- [darren.sh — Dev Terminal Setup with Ghostty + Tmux + Neovim](<https://darren.sh/cli/dev-term-setup/>)

## まとめ

- <strong>Ghostty / tmux / Claude Code は役割が違う 3 層</strong> — エミュレータ・マルチプレクサ・CLI を組み合わせると、永続化と並列実行が手に入ります
- <strong>インストールは </strong><strong>`brew install tmux`</strong><strong> で終わり</strong> — 設定なしでも基本機能は使えます
- <strong>覚えるのは Session / Window / Pane の 3 つと、それぞれのキーバインドくらい</strong> — `Ctrl+b ?` でいつでも見られます
- <strong>`.tmux.conf`</strong><strong> は最小構成から始める</strong> — prefix 変更・マウス・分割キー・base-index・history-limit だけでも結構変わります
- <strong>TPM + resurrect + continuum で永続化を自動に</strong> — マシンの再起動を気にしなくてよくなります
- <strong>Ghostty で使うなら true color / extended-keys / passthrough の 3 つは入れておく</strong>
- <strong>Claude Code は tmux のセッションの中で起動する</strong> — 並列タスクは別セッション + git worktree で分けておく

慣れてくると tmux なしの開発にはなかなか戻れなくなると思います。まずは Day 1 の「最低限の操作だけ覚える」から始めて、ちょっとずつ設定とプラグインを足していくのがおすすめです！
