# 【設定・環境構築】OpenClaw を WSL2 + Discord + OpenAI API でゼロからセットアップする

- URL: https://kt-tech.blog/blogs/openclaw-wsl2-discord-setup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-18
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: OpenClaw, Discord, WSL2, Node.js

## この記事でわかること

- OpenClaw を WSL2 に入れて Discord から使えるようにするまでの全工程
- Volta のシムが古い Node を参照してしまうときの回避策
- ウィザードが TTY を要求して進めないときに、認証ファイルを直接書く方法
- systemd で常時稼働させる設定と、Bot が無反応になる 4 つの原因

## 前提

WSL2（Ubuntu 22.04 など）、Node.js 22 以上（必須。20 系では動きません）、OpenAI API キー、Discord の Bot を作れるアカウント。

> **ポイント**
>
> セルフホスト型 AI アシスタント「OpenClaw」を WSL2 に入れて、Discord からいつでも話しかけられる AI エージェントを作るまでの手順をまとめました。

---

## 環境

| 項目 | バージョン/条件 |
| --- | --- |
| OS | WSL2 (Ubuntu 22.04 など) |
| Node.js | <strong>22 以上</strong>（22.12.0 以上推奨） |
| npm | 10.x |
| Volta | インストール済み |
| OpenAI API キー | `sk-proj-...` 形式 |
| Discord アカウント | Bot 作成権限あり |

> **注意**
>
> <strong>OpenClaw は Node.js 22 以上が必須です。20 系だと動かないので注意してください。</strong>

---

## 全体構成

```text
WSL2 (Linux)
├── openclaw (Node.js プロセス / systemd サービス)
│   ├── gateway (Discord ↔ Agent 間の仲介)
│   └── agent/main (OpenAI GPT-4o で動作するエージェント)
├── ~/.openclaw/ (設定・セッションデータ)
│   ├── openclaw.json (メイン設定)
│   ├── auth-profiles.json (API キー)
│   └── agents/main/ (エージェント設定)
└── ~/private/openclaw-playground/ (ワークスペース)
    ├── AGENTS.md, SOUL.md, USER.md ... (エージェント人格ファイル)
    └── skills/ (カスタムスキル)

Discord
└── Bot (トークンで接続) ← → gateway
```

---

## Step 1: Node.js 22 のインストール（Volta 経由）

```bash
# Node.js 22 最新版をインストール
volta install node@22

# npm も合わせてアップデート
volta install npm@10

# バージョン確認
node --version   # v22.x.x であること
npm --version    # 10.x.x であること
```

ワークスペースで Node 22 を固定したいので、`package.json` を作っておきます。

```bash
mkdir -p ~/private/openclaw-playground
cd ~/private/openclaw-playground
```

```json
{
  "name": "openclaw-playground",
  "private": true,
  "volta": {
    "node": "22.22.0"
  }
}
```

---

## Step 2: OpenClaw のインストール

```bash
npm install -g openclaw

# インストール確認
openclaw --version
```

---

## Step 3: Volta シムの問題を修正する

Volta のシムが、なぜか Node 22 じゃなくて Node 20 を見てしまうことがあります（う〜ん謎）。なので下記のラッパースクリプトを作って回避しました。

```bash
# Node 22 のパスを確認
ls ~/.volta/tools/image/node/
# → 22.22.0 が存在すること
```

```bash
# ワークスペースにラッパースクリプトを作成
cat > ~/private/openclaw-playground/openclaw << 'EOF'
#!/bin/bash
exec ~/.volta/tools/image/node/22.22.0/bin/node \
  ~/.volta/tools/image/node/22.22.0/bin/openclaw "$@"
EOF

chmod +x ~/private/openclaw-playground/openclaw
```

ここから先の `openclaw` コマンドは、全部このラッパースクリプト経由で叩きます。

```bash
cd ~/private/openclaw-playground
./openclaw --version   # Node 22 で動作することを確認
```

> **Tips**
>
> <strong>なんでこうなるのか</strong>: Volta はプロジェクトの `package.json` を読んで使う Node のバージョンを決めるんですが、グローバルインストールした shim のほうはシステムの Node を見てしまうことがあるみたいです。

---

## Step 4: 初期ウィザードの実行

```bash
./openclaw wizard
```

ウィザードでは下記を選びます。

| 質問 | 選択 |
| --- | --- |
| Gateway mode | `local`（ローカル起動） |
| AI provider | `OpenAI` |
| Messaging channel | `Discord` |

> **Tips**
>
> <strong>Claude の subscription は使えません</strong>（ここは使えたら嬉しかった...）。Claude を使いたいなら Anthropic API キーが必要です。

---

## Step 5: OpenAI API 認証の設定

ウィザードの認証設定は TTY が必要で、パイプ経由だと動きません。なので、もう直接ファイルを書いちゃいます。

```bash
# auth-profiles.json を作成
cat > ~/.openclaw/auth-profiles.json << 'EOF'
{
  "profiles": {
    "openai:manual": {
      "provider": "openai",
      "id": "openai:manual",
      "token": "sk-proj-YOUR_OPENAI_API_KEY"
    }
  }
}
EOF

# エージェント用にもコピー
mkdir -p ~/.openclaw/agents/main/agent/
cp ~/.openclaw/auth-profiles.json ~/.openclaw/agents/main/agent/auth-profiles.json
```

---

## Step 6: Discord Bot の作成と設定

### 6-1. Discord Developer Portal でボットを作成

1. Discord Developer Portal にアクセス
1. 「New Application」→ 名前を入力して作成
1. 左メニューの「Bot」→「Add Bot」
1. <strong>「Token」をコピー</strong>（後で使用）
1. 「Privileged Gateway Intents」で以下を <strong>ON</strong> にする：
- <strong>MESSAGE CONTENT INTENT</strong>
- <strong>SERVER MEMBERS INTENT</strong>（任意）

### 6-2. ボットをサーバーに招待

1. 左メニューの「OAuth2」→「URL Generator」
1. Scopes: `bot` にチェック
1. Bot Permissions: `Send Messages`, `Read Message History`, `Add Reactions` にチェック
1. 生成された URL をブラウザで開き、サーバーに招待

---

## Step 7: systemd サービスへの環境変数追加

OpenClaw は systemd サービスとして動くので、API キーは環境変数で渡します。

下記のサービスファイルは、Step 9 の `./openclaw gateway install` を実行すると作られます。まだ無いときは、先に install だけ実行してからここに戻ってきてください（その場合、Step 9 では install を飛ばして `daemon-reload` から進めます）。

```bash
# サービスファイルを編集
nano ~/.config/systemd/user/openclaw-gateway.service
```

`[Service]` セクションに下記を足します。

```text
Environment="OPENAI_API_KEY=sk-proj-YOUR_OPENAI_API_KEY"
# Notion スキルを使う場合
Environment="NOTION_API_TOKEN=ntn_YOUR_NOTION_TOKEN"
```

> **重要**
>
> サービスファイルに API キーを直書きすると、ファイルを読める人には丸見えです。気になるなら `EnvironmentFile=` で別ファイルに分けて、そっちを `chmod 600` にしておきましょう。2026年12月時点の公式ドキュメントでは、API キーの置き場所は `~/.openclaw/.env` が推奨されています。

---

## Step 8: Discord プラグインの有効化とチャンネル追加

```bash
# Discord プラグインを有効化（先にこれをやること！）
./openclaw plugins enable discord

# Discord チャンネルを追加
./openclaw channels add --channel discord
# → Bot Token の入力を求められる。Step 6 でコピーしたトークンを貼り付ける
```

OpenClaw の設定ファイルに Discord の設定が入ったか確認しておきます。

```bash
cat ~/.openclaw/openclaw.json | grep -A5 "discord"
```

---

## Step 9: ゲートウェイを systemd サービスとして起動

```bash
# systemd サービスをインストール
./openclaw gateway install

# サービスを起動
systemctl --user daemon-reload
systemctl --user start openclaw-gateway
systemctl --user enable openclaw-gateway  # 自動起動を有効化

# 起動確認
systemctl --user status openclaw-gateway
```

ログは下記で見られます。

```bash
journalctl --user -u openclaw-gateway -f
```

---

## Step 10: ユーザーペアリングの承認

Discord でボットに DM を送ると、最初はペアリングコードが返ってきます。

```text
OpenClaw: access not configured. Use the pairing code below to pair this account:
XXXXXXXX
```

このコードで承認します。

```bash
./openclaw pairing approve discord XXXXXXXX
```

ゲートウェイを再起動します。

```bash
systemctl --user restart openclaw-gateway
```

もう一回 DM を送ると、今度はちゃんと返事が来るはずです！

---

## Step 11: groupPolicy の設定（サーバー発言を許可）

デフォルトだと DM にしか反応せず、サーバーのチャンネルでの発言はスルーされます。サーバーでも使いたいなら下記です。

```bash
./openclaw config set channels.discord.groupPolicy open
```

> **Tips**
>
> `allowlist` のまま放置すると、Guild（サーバー）からのメッセージが完全に無視されます。しかもエラーも出ないので、「壊れてるのか設定なのか」が全然わからないんですよね...。サーバーで使うなら `open` に変えておきましょう。
>
> ただ、`open` にしていいのは、メンバーを信用できる身内だけのサーバーです。知らない人が入れるサーバーなら、公式ドキュメントの案内どおり、`allowlist` のままサーバー ID とユーザー ID を `channels.discord.guilds` に登録するか、メンション必須にしておきましょう。

設定を反映したいので、ゲートウェイを再起動します。

```bash
systemctl --user restart openclaw-gateway
```

---

## Step 12: ワークスペースディレクトリの設定

エージェントが作業するディレクトリを決めておきます。

```bash
./openclaw config set agents.defaults.workspace /home/user/private/openclaw-playground
```

これで、ボットが `ls` や `pwd` とかを実行したときに `~/private/openclaw-playground` をルートにして動いてくれます。

ワークスペースには下記のファイルが勝手に置かれます。

| ファイル | 役割 |
| --- | --- |
| `AGENTS.md` | エージェントの行動ルール |
| `SOUL.md` | エージェントの人格・価値観 |
| `USER.md` | ユーザー情報（手動で更新） |
| `TOOLS.md` | ツール・デバイス情報 |
| `IDENTITY.md` | エージェントの自己認識 |
| `MEMORY.md` | 長期記憶（メインセッションのみ読み込み） |

---

## Step 13: スキルの追加

カスタムスキルは、ワークスペースの `skills/` ディレクトリに置きます。

### スキルの構造

```text
skills/
└── my-skill/
    ├── SKILL.md          # 必須: 発動条件と手順
    └── references/       # 任意: 詳細リファレンス
        └── details.md
```

### SKILL.md のフォーマット

```markdown
---
name: my-skill
description: このスキルが何をするか、いつ使うかを明確に書く。「〇〇して」と言われたら使用する。
---

# スキル名

## 手順

1. ステップ1
2. ステップ2
...
```

### スキルの確認

```bash
./openclaw skills list
# → ✓ ready で自分のスキルが表示されれば成功
```

スキルのソースが `openclaw-workspace` になっていれば、ワークスペースからちゃんと読み込まれています。

---

## トラブルシューティング

### Bot が何も返答しない（サーバーで）

<strong>原因</strong>: `groupPolicy` が `allowlist` になっている

```bash
./openclaw config set channels.discord.groupPolicy open
systemctl --user restart openclaw-gateway
```

### openclaw: command not found または Node バージョンエラー

<strong>原因</strong>: Volta シムが Node 20 を参照している

```bash
# ラッパースクリプト経由で実行
cd ~/private/openclaw-playground
./openclaw --version
```

### Bot に DM すると「access not configured」が返ってくる

<strong>原因</strong>: ユーザーペアリングが未完了

```bash
./openclaw pairing approve discord <コード>
systemctl --user restart openclaw-gateway
```

### OpenAI API エラー（401 Unauthorized）

<strong>原因</strong>: API キーが systemd サービスに渡されていない

```bash
# サービスファイルを確認
grep OPENAI ~/.config/systemd/user/openclaw-gateway.service

# 追加されていない場合は編集して再起動
systemctl --user daemon-reload
systemctl --user restart openclaw-gateway
```

### ボットを追加したのにサーバーに表示されない

<strong>原因</strong>: Bot の Intents が有効になっていない

Discord Developer Portal → Bot → Privileged Gateway Intents → <strong>MESSAGE CONTENT INTENT</strong> を ON にして、ゲートウェイを再起動すれば OK です。

---

## まとめ

OpenClaw は Node.js 22 以上が必須なので、Volta でバージョン管理しているならシムの問題に注意してください。認証は `auth-profiles.json` を直接作っちゃうのが確実で、systemd サービスに `OPENAI_API_KEY` を渡すのも忘れずに。サーバーで使うなら `groupPolicy: open` にします。

Discord で「記事化して」とか話しかけると、ワークスペースの `skills/` に置いた対応するスキルが勝手に動いてくれます（これはかなり便利）。

---

## 参考リンク

- [Discord Developer Portal](<https://discord.com/developers/applications>)
- [OpenAI API Keys](<https://platform.openai.com/api-keys>)
- [Volta - JavaScript Tool Manager](<https://volta.sh/>)
- [Gemma 4 を Ollama でローカル起動して OpenClaw と接続する（別記事）](<https://kt-tech.blog/blogs/gemma4-ollama-openclaw-local-setup>)
