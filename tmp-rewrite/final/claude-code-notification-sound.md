# 【効率化】Claude Code の通知音設定 - タスク完了を見逃さない

- URL: https://kt-tech.blog/blogs/claude-code-notification-sound
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Claude Code

## この記事でわかること

- ターミナルのベル音で済ませる一番簡単な設定
- Notification hook で、通知の種類ごとに違う音を鳴らす方法
- macOS / WSL / Linux それぞれの音の鳴らし方と、鳴らないときの切り分け

## 前提

Claude Code を日常的に使っていること。~/.claude/settings.json を編集できれば十分です。

> **ポイント**
>
> Claude Code でタスクが終わったときに、音で知らせてもらう設定です。長い処理の間、ずっと画面を見張っておかなくてよくなります。

## はじめに

Claude Code でビルドやテストを回している間、ずっと画面を眺めてたりしませんか？通知音を設定しておけば、終わったときに音で教えてくれるので、他の作業をしながら待てます。地味にありがたいです。

---

## 方法1: Terminal Bell（シンプル）

通知チャンネルをターミナルベルにするだけの、一番シンプルなやり方です。

```bash
claude config set --global preferredNotifChannel terminal_bell
```

> **注意**
>
> <strong>設定方法はその後変わりました。</strong>今の Claude Code には対話的な設定画面があるので、<strong>`/config`</strong><strong> と打って Settings から選ぶ</strong>のが確実です（`/config key=value` で直接指定もできます）。上のコマンドが効かなかったらそっちを使ってください。設定が反映されたかは `/status` で見られます。

これで、タスクが終わったときにターミナルのベルが鳴るようになります。動くかどうかは `echo -e "\a"` で試せます。

## 方法2: Hooks（カスタマイズ可能）

もうちょっと細かく設定したい人向けです。好きなサウンドファイルを指定したり、通知の種類ごとに違う音を鳴らしたりできます。設定ファイルは `~/.claude/settings.json` です。

### 基本設定（macOS）

```json
{
  "hooks": {
    "Notification": [
      {
        "matcher": "idle_prompt",
        "hooks": [
          {
            "type": "command",
            "command": "afplay /System/Library/Sounds/Glass.aiff"
          }
        ]
      }
    ]
  }
}
```

### 通知タイプ（matcher）の種類

| matcher | 発火するタイミング |
| --- | --- |
| `agent_completed` | バックグラウンドのセッションが終わった、または失敗した時（agent view を開いている間だけ） |
| `agent_needs_input` | 主に、バックグラウンドのセッションが入力待ちになった時（agent view を開いている間） |
| `idle_prompt` | Claude の応答が終わってから約60秒、何も入力していない時 |
| `permission_prompt` | ツール実行の許可を求める時 |
| `auth_success` | 認証成功時 |
| `elicitation_dialog` | MCP サーバーが入力を求めた時 |
| `elicitation_url_dialog` | MCP サーバーが URL 入力を求めた時 |
| `elicitation_complete` | 入力のやりとりが完了した時 |
| `elicitation_response` | 入力に応答があった時 |

> **Tips**
>
> 普通の会話で作業が終わったのを知りたいなら、`idle_prompt` を使います。応答が終わって約60秒たってから鳴るので、すぐ鳴らしたいときは `Notification` の代わりに `Stop` の hook に同じコマンドを書きます（`Stop` は Claude の応答が終わるたびに動き、matcher は使えません）。`agent_completed` はバックグラウンドのセッション用です。

### 複数の通知タイプに対応する設定

```json
{
  "hooks": {
    "Notification": [
      {
        "matcher": "permission_prompt",
        "hooks": [
          {"type": "command", "command": "afplay /System/Library/Sounds/Ping.aiff"}
        ]
      },
      {
        "matcher": "idle_prompt",
        "hooks": [
          {"type": "command", "command": "afplay /System/Library/Sounds/Glass.aiff"}
        ]
      }
    ]
  }
}
```

## macOS で使えるシステムサウンド

`/System/Library/Sounds/` に入っている標準のサウンドファイルが使えます。

- `Glass.aiff` - クリアなガラス音（おすすめ）
- `Ping.aiff` - 短いピン音
- `Submarine.aiff` - 潜水艦のソナー音
- `Blow.aiff` - ポップな音

```bash
# 利用可能なサウンド一覧を確認
ls /System/Library/Sounds/

# サウンドを試聴
afplay /System/Library/Sounds/Glass.aiff
```

## プラットフォーム別の設定

### Windows（WSL）

```json
"command": "powershell.exe -c [System.Media.SystemSounds]::Beep.Play()"
```

### Linux

```json
"command": "paplay /usr/share/sounds/freedesktop/stereo/complete.oga"
```

## VS Code での設定

VS Code のターミナルで Terminal Bell を使うときは、設定画面で「terminal bell」と検索して、<strong>Terminal &gt; Integrated: Enable Bell</strong> をオンにしておいてください。

---

## Tips

> **Tips**
>
> `/hooks` と打つと、設定済みの hook を一覧で見られます。見るだけの画面なので、追加や変更は `settings.json` を直接編集します。書いた hook が読み込まれているかを確かめるのに使えます。

> **注意**
>
> hook の `command` は<strong>フルパスで書いておく</strong>のが安全です。hook は自分のシェルの設定（`.zshrc` など）を読まない環境で動くことがあるので、alias や PATH 頼みのコマンドは割と見つからなかったりします。上の例の `afplay` は macOS の標準パスにあるので、そのままで動きます。

## トラブルシューティング

音が鳴らないときは、下記を見てみてください。

1. `echo -e "\a"` で鳴るか試す（ターミナル側の問題かどうかの切り分け）
1. iTerm2: Preferences → Profiles → Terminal → 「Silence bell」のチェックを外す
1. システムの音量がミュートになっていないか(地味に見落としがち)

## まとめ

とりあえず鳴ればいいなら `terminal_bell` の設定がおすすめです。音を選んだり、通知の種類ごとに音を分けたりしたいなら、Hooks で設定します。Hooks のコマンドは OS に合わせて変えてください。

## 参考リンク

- [Claude Code: Hooks reference](<https://code.claude.com/docs/en/hooks>)
- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
