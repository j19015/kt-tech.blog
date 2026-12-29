# 【設定・環境構築】Gemma 4 を Ollama でローカル起動して OpenClaw と接続する

- URL: https://kt-tech.blog/blogs/gemma4-ollama-openclaw-local-setup
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-04-03
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築
- タグ: Ollama, Gemma, OpenClaw, LocalLLM, WSL2

## この記事でわかること

- Gemma 4 E4B を Ollama でローカル起動する手順と、必要な VRAM・ディスク容量
- OpenClaw の推論先を有料 API からローカルモデルに切り替える方法
- API キーを完全に外し、データを外部に送らない環境にする手順

## 前提

WSL2（Ubuntu 22.04）/ NVIDIA GPU（VRAM 6GB 以上、余裕を見るなら 8GB）/ OpenClaw インストール済み / nvidia-smi が WSL2 から GPU を認識していること。モデルのダウンロードに約 9.6GB のディスク容量を使います。

> **メモ**
>
> Google が 2026年4月に出した Gemma 4 E4B を Ollama でローカルに立てて、セルフホスト型の AI エージェント基盤 OpenClaw とつなぐまでの手順です。有料の API キーなし・データを外に送らずに動く AI エージェント環境ができあがります。

---

## はじめに

Claude や GPT-4o みたいなクラウド AI を使い続けていると、正直 API の費用が気になってくるんですよね。あと「自分のデータを外のサービスに送りたくない」という場面も増えてきました。

そんな中、2026年4月に Google が Gemma 4 を Apache 2.0 ライセンスで出しました。コーディング性能が前の世代からめちゃくちゃ上がっていて、ローカルで動かしても普通に使えるレベルになってます。

そこで、この Gemma 4 の E4B というモデルを OpenClaw から使えるようにします。やることは、<strong>推論の行き先を有料 API から手元の Ollama に向け直す</strong>だけです。意外とシンプルです。

```mermaid
flowchart LR
    A["OpenClaw"] -->|ollama provider| B["Ollama"]
    B -->|推論| C["Gemma 4 E4B"]
    A -.->|ここを外す| D["OpenAI API<br>従量課金"]
```

---

## Gemma 4 E4B とは

Gemma 4 は Google DeepMind が 2026年4月2日にリリースしたオープンモデルです。

| モデル | 実効パラメータ | コンテキスト | VRAM (Q4) |
| --- | --- | --- | --- |
| E2B | 2.3B | 128K | ~4 GB |
| <strong>E4B</strong> | <strong>4.5B</strong> | <strong>128K</strong> | <strong>~6 GB</strong> |
| 26B A4B | 3.8B active | 256K | ~17 GB |
| 31B | 31B | 256K | ~20 GB |

E4B はテキスト・画像・音声・動画の入力に対応したマルチモーダルなモデルです。

> **ポイント**
>
> <strong>VRAM とダウンロードサイズは別物です。</strong>E4B は Q4 量子化で VRAM 約 6GB が目安で、`ollama pull` で落とすモデルファイルは 9.6GB ありました（2026年12月時点の Ollama の一覧では、Q4_K_M 版は 6.6GB になっています）。ややこしいので注意です。
>
> コンテキストの分のメモリも別に使うので、8GB の GPU に全部載っているかは、モデルを動かした状態で `ollama ps` を叩いて確かめましょう。PROCESSOR の列が `100% GPU` なら全部 GPU に載っています。CPU の割合が出ているときは、載りきらない分がメインメモリに回っています。

コーディング性能の指標である Codeforces ELO は Gemma 3 の 110 → 2150 と、とんでもなく上がってます。

---

## Step 1: OpenClaw のアップデート

Ollama プロバイダーは OpenClaw <strong>2026.4.2</strong> 以降に同梱されています。まずはバージョンを確認します。

```bash
openclaw --version
```

古ければアップデートします。

```bash
npm install -g openclaw
```

アップデートしたら、Ollama のプラグインが入ったか確認します。

```bash
openclaw plugins list | grep ollama
```

以下のように `loaded` と出れば OK です。

```text
│ @openclaw/ollama-provider │ ollama │ openclaw │ loaded │
```

---

## Step 2: Ollama のインストール

WSL2 のターミナルで叩きます（sudo のパスワードがいります）。

まず `zstd` をインストールします（Ollama のインストーラーが解凍に使います）。

```bash
sudo apt-get install -y zstd
```

次に Ollama をインストールします。

```bash
curl -fsSL https://ollama.com/install.sh | sudo sh
```

インストールが終わったら、動くか確認します。

```bash
ollama --version
```

---

## Step 3: Gemma 4 E4B のダウンロード

```bash
ollama pull gemma4:e4b
```

約 9.6 GB のダウンロードが始まるので、一旦お茶でも飲んで待ちましょう。終わったらモデル一覧で確認します。

```bash
ollama list
# NAME          ID              SIZE
# gemma4:e4b    c6eb396dbd59    9.6 GB
```

単体でちゃんと動くか試してみます。

```bash
curl -s http://localhost:11434/api/generate \
  -d '{"model":"gemma4:e4b","prompt":"hello","stream":false}' \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['response'])"
```

返事が返ってくれば Ollama はちゃんと動いてます。

---

## Step 4: OpenClaw に Ollama を設定する

### 4-1. Ollama モデルをデフォルトに設定

```bash
openclaw models set ollama/gemma4:e4b
```

設定を確認します。

```bash
openclaw models status
# Default: ollama/gemma4:e4b
```

### 4-2. 有料 API を削除する

いらなくなった OpenAI などのモデル設定を外します。

```bash
openclaw config set agents.defaults.models --json '{"ollama/gemma4:e4b": {}}'
```

`auth-profiles.json` からも有料の API キーを消しておきます。書き換えるのは下記の2ファイルです。

- `~/.openclaw/auth-profiles.json`
- `~/.openclaw/agents/main/agent/auth-profiles.json`

```json
{
  "profiles": {
    "ollama:local": {
      "provider": "ollama",
      "id": "ollama:local",
      "token": "ollama-local"
    }
  }
}
```

### 4-3. OLLAMA_API_KEY を永続化する

`~/.bashrc` に追記します。

```bash
echo 'export OLLAMA_API_KEY=ollama-local' >> ~/.bashrc
source ~/.bashrc
```

systemd のサービス経由でも渡るように、サービスファイルにも足しておきます。

```text
# ~/.config/systemd/user/openclaw-gateway.service の [Service] セクションに追加
Environment="OLLAMA_API_KEY=ollama-local"
```

変更を反映します。

```bash
systemctl --user daemon-reload
openclaw gateway restart
```

---

## Step 5: 動作確認

エージェントにメッセージを送って、返事が来るか確認します。

```bash
OLLAMA_API_KEY=ollama-local openclaw agent --local --agent main -m "hello"
```

下記のような返事が返ってくれば成功です！

```text
Hello! I'm ready to help you with whatever you need.
```

Discord などのチャンネル経由でも同じように動きます。

---

## うまく動かないとき

> **注意**
>
> <strong>GPU が使われていない（推論が極端に遅い）</strong>
>
> まず WSL2 で `nvidia-smi` が通るか見てみてください。通っていれば Ollama は勝手に GPU を使ってくれます。通らないなら CPU で推論しちゃってるので、先に WSL2 側の GPU パススルーの設定を直す必要があります。

> **Tips**
>
> <strong>VRAM が足りない</strong>ときは `gemma4:e2b`（VRAM 約 4GB）に下げれば動きます。速度が出ないときは `ollama show gemma4:e4b` で Q4 量子化になっているか、Ollama が立ち上がらないときは `systemctl status ollama` を見てみてください。

---

## まとめ

OpenClaw 2026.4.2 から Ollama のプロバイダーが標準で入ったので、`openclaw models set ollama/gemma4:e4b` の一行でモデルを切り替えられます (楽)。有料の API キーも消せば、API 課金なしでローカルだけで動く AI エージェント環境のできあがりです。

Gemma 4 E4B は Apache 2.0 ライセンスなので、商用でも使えます。

---

## 参考リンク

- [Gemma 4 - Google DeepMind](<https://deepmind.google/models/gemma/gemma-4/>)
- [Ollama 公式サイト](<https://ollama.com/>)
- [OpenClaw 公式ドキュメント](<https://docs.openclaw.ai/>)
- [Gemma 4 on Hugging Face](<https://huggingface.co/google/gemma-4-e4b-it>)

どのモデルにするか、どの GPU を買うかで迷っている方や、OpenClaw 自体のセットアップから始める方は下記もどうぞ。

- [ローカルLLMのモデル選びと必要なマシンスペック](<https://kt-tech.blog/blogs/local-llm-comparison-2026-hardware-guide>)
- [OpenClaw を WSL2 で立ち上げて Discord から使う](<https://kt-tech.blog/blogs/openclaw-wsl2-discord-setup>)
