# 【設定・環境構築】Ghostty + herdr CLI から herdr app に乗り換える — 同じ名前の別製品だった

- URL: https://kt-tech.blog/blogs/herdr-app-migration-from-cli
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-10-30
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Terminal, Ghostty, macOS, zsh

## この記事でわかること

- herdr CLI と herdr app は設定もエージェントも共有しない別製品であること
- CLI の config.toml の設定が app ではどこに対応するか（settings.json・keys.json・themes）
- app に無い tokyo-night テーマを themes/*.json で持ち込む方法
- Ghostty のフォント設定と旧ワークスペースを引き継ぐ移行スクリプトの中身
- 移行時に気をつける点（テレメトリ、CLI サーバーを止めるタイミング）

## 前提

macOS（Apple Silicon）/ herdr CLI 0.9.5 / zsh。herdr を Ghostty の中で使っていた人向けです。app の macOS 版は Apple Silicon 向けだけで、Intel Mac はソースからのビルドになります。

[前に書いた記事](<https://kt-tech.blog/blogs/terminal-stack-for-coding-agents>)で Ghostty + herdr という構成に落ち着いてから、しばらくそのまま Claude Code を使っていました。そこに herdr のデスクトップアプリ（herdr app）が出てきたので、とりあえず乗り換えてみることにしました。herdr CLI を選んだ理由は、[tmux・herdr・cmux を比べた記事](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>)に書いています。

最初は「CLI のアプリ版でしょ、設定はそのまま読んでくれるはず」と思っていたんですが、調べてみると<strong>同じ herdr という名前の、別の製品</strong>でした。（名前同じなのに...）設定ファイルの場所も形式も違うし、CLI で動いているエージェントは app からは見えません。なので今回は、移すものを1つずつ確かめて、1本のスクリプトにまとめることにしました。

> **メモ**
>
> <strong>この記事でやること</strong>
>
> - herdr CLI と herdr app の違いを整理する
> - CLI の設定（テーマ・通知・キー）を app の設定ファイルに対応づける
> - Ghostty のフォントと旧ワークスペースを引き継ぐ移行スクリプトを書く

## はじめに

乗り換えの動機は割と単純で、ターミナル（Ghostty）とマルチプレクサ（herdr CLI）を2つ起動して使うより、1つのアプリにまとまっていたほうが楽そうだったからです。herdr app はターミナルとエージェントの管理を1つのウィンドウでやるアプリで、サイドバーにワークスペース（app では space）とエージェントの状態が並びます。

## 対象読者

- herdr CLI を使っていて、herdr app が気になっている方
- Ghostty + マルチプレクサの構成から、アプリ1つにまとめたい方

---

## herdr CLI と herdr app は別物

移行を始める前に、この2つが別の製品だと知っておいてください。公式サイトの FAQ にも「2つはエージェントを共有しないので、片方で動いているものはもう片方に出てこない」と書かれています。

|  | herdr CLI（TUI） | herdr app |
| --- | --- | --- |
| リポジトリ | herdrdev/herdr | herdrdev/herdr-app |
| 起動 | ターミナルの中で `herdr` | ウィンドウのアプリ |
| ターミナルを動かすもの | herdr のサーバー | herdr-core（コマンドは `hc`） |
| 設定の場所 | `~/.config/herdr/config.toml` | `~/.config/herdr-app/` 以下の JSON |
| 操作用 CLI | `herdr` | `herdr-app` |

> 図: 名前は似ているが別の製品。CLI は Ghostty の中で動く TUI で、app はウィンドウを持つアプリ。ターミナルを動かす本体も、設定の場所も、操作用のコマンド名も分かれている。app のインストーラは herdr コマンドを触らないので、両方を同時に入れておける。（図は記事ページで表示しています）

app のほうは「ウィンドウはターミナルを並べるだけで、ターミナル自体は core が動かしている」という作りみたいです。なのでウィンドウを閉じてもターミナルは動き続けます。

## インストール

インストールは公式のインストーラを使いました。

```bash
curl -fsSL https://releases.herdr.dev/app/install.sh | sh
```

一応スクリプトの中身も読んでみると、やっていることは下記の3つでした。

- `~/Applications/Herdr.app` にアプリを置く
- `~/.local/bin/herdr-app` にコマンドのシンボリックリンクを作る
- herdr-core が無ければ `~/.local/bin/herdr-core` と `hc` を入れる

気になっていたのは CLI の `herdr` コマンドと衝突しないかでしたが、app 側が使う名前は `herdr-app`・`herdr-core`・`hc` だけで、`herdr` は触りません。なので CLI と app は同時に入れておけます。ひと安心。

## 設定ファイルの対応

app の設定は `~/.config/herdr-app/` にまとまっています。初回起動すると下記のような構成ができます。

```text
~/.config/herdr-app/
├── AGENTS.md        # 設定と mod の書き方の説明（app が書き出す）
├── settings.json    # 人に紐づく設定（ズーム・音・フォント・テーマ）
├── keys.json        # キー割り当て
├── layouts/         # 画面の構成（main.json など）
├── mods/            # UI 部品（サイドバー、タブバー、ファイルパネル…）
└── themes/          # テーマ（*.json）
```

CLI で使っていた設定は、意外とこの5項目だけでした。

```toml
onboarding = false
[theme]
name = "tokyo-night"
auto_switch = false

[ui.toast]
delivery = "system"

[ui]
show_agent_labels_on_pane_borders = true
```

それぞれ app のどこに当たるかを色々調べた結果が下記です。

| CLI の設定 | app での扱い |
| --- | --- |
| `theme.name = "tokyo-night"` | app の同梱テーマは graphite・ink・moss・paper・atom-one-dark で、tokyo-night は無い。`themes/tokyo-night.json` を自分で書く |
| `theme.auto_switch = false` | app はテーマを `{ "light": ..., "dark": ... }` で書くとシステムの明暗に追従する。固定したいときは `settings.json` の `appearance` で決める |
| `ui.toast.delivery = "system"` | 同じ設定は見つからず。app は音（`settings.json` の `sounds`）と app 内のトーストで知らせる |
| `show_agent_labels_on_pane_borders` | 対応する設定なし |
| `onboarding = false` | 不要 |

### テーマを持ち込む

テーマファイルの形式は `background`・`foreground`・`selection`・`cursor` と16色の `ansi` で、パネルの色はここから自動で作られます。`colors` で個別の色を上書きすることもできます。Tokyo Night の配色で書くとこんな感じです。

```json
{
  "background": "#1a1b26",
  "foreground": "#c0caf5",
  "selection": "#283457",
  "cursor": "#c0caf5",
  "ansi": [
    "#15161e", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#a9b1d6",
    "#414868", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#c0caf5"
  ],
  "colors": { "accent": "#7aa2f7" }
}
```

`themes/` に置いたファイルは設定画面のテーマ一覧に自動で出てきます。地味に便利です。`settings.json` からはファイル名で指定します。

```json
{
  "theme": "tokyo-night",
  "appearance": "dark",
  "sounds": { "enabled": true }
}
```

### キー割り当て

`keys.json` は `global`・`terminal`・`layout:<name>`・`mod:<name>` のセクションに分かれていて、値には app のコマンド名を書きます。とりあえず今回は、次の記事で作る Markdown プレビューを開くキーだけ足しました。

```json
{
  "global": { "cmd-shift-m": "mod.open:md-preview" },
  "mod:md-preview": { "cmd-e": "md-preview.toggle", "cmd-r": "md-preview.reload" }
}
```

使えるコマンドは `herdr-app commands` で一覧できます。`herdr-app do pane.split:right` のようにシェルから実行もできるので、スクリプトからも app を操作できます。これはかなり嬉しい。

## 移行スクリプト

ここまでの作業を、何度実行しても同じ結果になるスクリプトにまとめました。全体は下記のような流れです。

1. app が入っていなければ公式インストーラで入れる
1. テーマ・キー・mod を `~/.config/herdr-app/` に置く（既存ファイルは `.bak-日時` で退避）
1. Ghostty の設定からフォントを読んで `settings.json` を書く
1. `~/.zshrc` に PATH などを追記する（目印のコメントで二重追記を防ぐ）
1. `herdr-app check` で mod がエラーなく読めるか確かめる

Ghostty のフォントは、設定ファイルから `font-family` と `font-size` の最初の行だけ抜き出しています。macOS の Ghostty は `~/.config/ghostty/config` ではなく `~/Library/Application Support/com.mitchellh.ghostty/config` に設定を置くことがあるみたいなので、両方を見るようにしています。

```bash
for c in "$HOME/Library/Application Support/com.mitchellh.ghostty/config" "$HOME/.config/ghostty/config"; do
  if [[ -f "$c" ]]; then GCONF="$c"; break; fi
done
FONT="$(sed -nE 's/^[[:space:]]*font-family[[:space:]]*=[[:space:]]*"?([^"]*)"?[[:space:]]*$/\1/p' "$GCONF" | head -1)"
SIZE="$(sed -nE 's/^[[:space:]]*font-size[[:space:]]*=[[:space:]]*([0-9.]+).*$/\1/p' "$GCONF" | head -1)"
```

フォントを書かなかった場合、app は同梱の JetBrains Mono を使います。app の `font_size` はズーム1倍のときのピクセル数なので、Ghostty のポイント数をそのまま入れても大きくはずれません。

### ワークスペースも移す

CLI のワークスペースは `~/.config/herdr/session.json` に保存されています。各ワークスペースの `identity_cwd` がそのフォルダなので、重複を除いて app の space として作り直します。

```bash
python3 - "$HOME/.config/herdr/session.json" <<'PY' | while IFS= read -r d; do
import json, sys
seen = []
for w in json.load(open(sys.argv[1]))["workspaces"]:
    d = w.get("identity_cwd")
    if d and d not in seen: seen.append(d)
print("\n".join(seen))
PY
  herdr-app do space.new --folder "$d"
done
```

ただ、移るのはフォルダだけで、中で動いていた Claude Code のセッションは移りません。CLI と app はエージェントを共有しないので、必要なら app 側で `claude --resume` し直すことになります。ここはちょっと残念...

## app の設定を調べるなら AGENTS.md

色々調べていて一番役に立ったのが、app が `~/.config/herdr-app/` に書き出す `AGENTS.md` でした。設定ファイルの全キー、コマンドの一覧、mod の書き方までがエージェント向けにまとまっています。これはかなりありがたかったです。同じ場所には mod 用の型定義（`herdr.d.ts`、`gpui-kit.d.ts`）も置かれます。

<strong>Claude Code に app の設定を頼むなら、まずこのファイルを読ませるのが早い</strong>と思います。今回の移行も、ほとんどこの `AGENTS.md` と型定義を頼りに進めました。

## Tips

- テレメトリ（匿名の利用データ送信）は最初からオンになっています。止めたい方は `settings.json` に `"telemetry": false` を入れましょう
- CLI の `herdr server stop` はペインで動いているプロセスを全部終わらせます。CLI 側で作業中のエージェントが片付いてから止めた方が安全です（うっかりやると悲しいことになります）
- 同梱のレイアウトや mod は app を起動するたびに上書きされます。手を入れたいときは複製してから編集します（次の記事で詳しく書きます）
- 操作がおかしくなったら `ctrl-alt-shift-escape` でレイアウトと `keys.json` を初期状態に戻せます。困ったらとりあえずこれを押してみてください

## まとめ

- herdr CLI と herdr app は同じ名前の別製品で、設定の場所も形式も違い、エージェントも共有しない
- CLI の設定のうちテーマは `themes/*.json` で持ち込める。システム通知の設定には同じものが無かった
- インストーラは `herdr` コマンドを触らないので、CLI と並べて置いておける
- 移行はテーマ・キー・フォント・ワークスペースのフォルダを1本のスクリプトにまとめると、やり直しが楽
- 設定を調べるなら、app が書き出す `AGENTS.md` と型定義を読むのが一番確実

次の記事では、app の UI 部品（mod）を書いて、ファイルパネルで Markdown や PDF をプレビューできるようにした話を書こうと思います。

## 参考リンク

- [herdr 公式サイト](<https://herdr.dev/>)
- [herdrdev/herdr-app（GitHub）](<https://github.com/herdrdev/herdr-app>)
- [Ghostty・tmux・herdr・cmux をどう積むか（前の記事）](<https://kt-tech.blog/blogs/terminal-stack-for-coding-agents>)
- [herdr を実際に使ってみる（前の記事）](<https://kt-tech.blog/blogs/herdr-agent-state-in-practice>)
- [Claude Code に対話コマンドを任せる — tmux・herdr・cmux の比較（前の記事）](<https://kt-tech.blog/blogs/terminal-multiplexer-for-coding-agents>)
