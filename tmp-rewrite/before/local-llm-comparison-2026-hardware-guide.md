# 【学習メモ】2026年4月 ローカルLLM比較 — Gemma 4・Llama 4・Qwen3.5 をハードウェア別に選ぶ

- URL: https://kt-tech.blog/blogs/local-llm-comparison-2026-hardware-guide
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-04-03
- 最終更新: 2026-12-25
- カテゴリ: 学習メモ
- タグ: LocalLLM, Gemma, Ollama, LLM

## この記事でわかること

- 2026 年 4 月時点の主要ローカル LLM を、ライセンスと必要 VRAM で並べた比較表
- VRAM 8GB / 16GB / 24GB / Apple Silicon ごとの具体的な推しモデル
- クラウド AI を置き換えられる用途と、まだ無理な用途の線引き
- Ollama / LM Studio / llama.cpp / MLX の使い分け

## 前提

特にありません。手持ちの GPU の VRAM 容量を把握していると選びやすいです。なおこれは 2026 年 4 月時点の比較です。

> **ポイント**
>
> 2026年4月に Google の Gemma 4 が出て、ローカル LLM の勢力図がかなり変わりました。この記事では主なモデルを比べて、手持ちのハードウェアだとどれがいいかを整理してみます。

---

## はじめに

ローカル LLM は 2026 年に入ってからかなりのスピードで進化してます。特に 2026年4月に Google が <strong>Gemma 4</strong> を Apache 2.0 ライセンスで出したことで、「無料・完全ローカルで、商用でも使える AI 環境」を作れる選択肢が一気に増えました。これはかなり嬉しい。

この記事では、実際にローカル環境を作るときに候補になりそうなモデルを比べて、ハードウェアごとのおすすめをまとめておきます。

---

## 主要モデル比較表

| モデル | アクティブパラメータ | コンテキスト | ライセンス | ローカル実用性 |
| --- | --- | --- | --- | --- |
| <strong>Gemma 4 31B</strong> | 31B | 256K | Apache 2.0 | 優 24GB GPU |
| <strong>Gemma 4 26B MoE</strong> | 3.8B active | 256K | Apache 2.0 | 優 16〜18GB |
| <strong>Gemma 4 E4B</strong> | 4.5B | 128K | Apache 2.0 | 優 8GB GPU |
| Llama 4 Scout | 17B active（全体は109B） | <strong>10M</strong> | Meta License | 不可（4bit でも約67GB） |
| Mistral Small 4 | 6B active（全体は119B） | 256K | Apache 2.0 | 不可（サーバー専用） |
| Qwen3.5-9B | 9B | 256K | Apache 2.0 | 優 8GB GPU |
| Phi-4 14B | 14B | 16K | MIT | 良 16GB GPU |
| DeepSeek V3.2 | 37B active | 128K | MIT | 不可（サーバー専用） |

---

## 各モデルの特徴

### Gemma 4（Google DeepMind・2026年4月）

今回の一番の目玉です。

- <strong>Apache 2.0 ライセンス</strong>: Gemma 1/2/3 の独自ライセンスから完全に切り替わりました。商用利用・再配布・改変が自由にできます
- <strong>コーディング性能がめちゃくちゃ上がった</strong>: Codeforces ELO が Gemma 3 の 110 → 2150 (桁が違う...)
- <strong>マルチモーダル</strong>: 全バリアントが画像・動画に対応していて、E4B は音声入力もいけます
- <strong>Per-Layer Embeddings (PLE)</strong>: 各レイヤーにトークンの情報を渡す新しいアーキテクチャで、パラメータあたりの効率がかなり良くなってます

### Llama 4 Scout（Meta・2025年4月）

- <strong>全体は109B</strong>: 17B は1トークンごとに動く分だけの数です。動かない分の重みもメモリに載せるので、4bit に量子化しても約67GB（Ollama の Q4_K_M）になります。Meta が目安に挙げているのは H100（80GB）1枚で、16GB や 24GB の GPU には載りません
- <strong>コンテキストウィンドウ 10M トークン</strong>: Meta の公称値です。入力が長いほどメモリも余計に使うので、手元の PC で使い切るのは難しいと思います
- ライセンスは Meta の独自ライセンス（Apache 2.0 よりは縛りがあります）

### Qwen3.5-9B（Alibaba・2026年3月）

- <strong>8GB VRAM クラスなら一番強い</strong>: 54〜58 tokens/sec、32K コンテキストで 6.96GB VRAM
- Apache 2.0 ライセンス
- 多言語に強いです（公式の説明では201の言語と方言に対応）

### Phi-4（Microsoft）

- 数学・推論寄りのデータで訓練されていて、パラメータ数の割に結構賢いです
- 14B/Q4 で 16GB VRAM に収まります
- MIT ライセンス

---

## ハードウェア別おすすめ構成

### GPU VRAM 8GB（RTX 4060・RTX 3060 等）

| 用途 | おすすめモデル | 理由 |
| --- | --- | --- |
| 汎用 | <strong>Qwen3.5-9B (Q4)</strong> | 54〜58 t/s、6.96GB に収まる |
| マルチモーダル | <strong>Gemma 4 E4B (Q4)</strong> | 5.5〜6GB、画像・音声・動画対応 |
| 軽量 | Phi-4-mini (3.8B) | 3.5GB、数学・推論特化 |

```bash
ollama run qwen3.5:9b    # 汎用途
ollama run gemma4:e4b    # マルチモーダル用途
```

### GPU VRAM 16GB（RTX 4080・RX 7800 XT 等）

| 用途 | おすすめモデル | 理由 |
| --- | --- | --- |
| ベスト全能 | <strong>Gemma 4 26B A4B (Q4)</strong> | 4bit の重みだけで14.4GB、3.8B active。16GB だとぎりぎりなので、コンテキストは短めにする |

```bash
ollama run gemma4:26b
```

### GPU VRAM 24GB（RTX 4090・RTX 3090 等）

| 用途 | おすすめモデル | 理由 |
| --- | --- | --- |
| ベスト全能 | <strong>Gemma 4 31B (Q4)</strong> | 17〜20GB、LMArena オープン 3 位 |
| コーディング | Gemma 4 31B | Codeforces ELO 2150 |

```bash
ollama run gemma4:31b
```

### Apple Silicon

| チップ | おすすめモデル |
| --- | --- |
| M3 / 16GB | Gemma 4 E4B、Qwen3.5-9B |
| M3 Pro / 36GB | Gemma 4 26B A4B |
| M4 Max / 64GB | Gemma 4 31B |

Apple Silicon なら MLX を使うと llama.cpp より速く動きます。

---

## クラウド AI の代わりになる用途

### ほぼ置き換えられる（90%+）

- ユニットテストの生成
- コード解説・ドキュメント生成
- 文書要約・翻訳
- SQL / スクリプト / Regex 補助
- 構造化データ抽出

### まぁまぁ置き換えられる（70〜80%）

- 中小規模のコード生成
- 一般的なライティング補助
- 簡単なエージェントワークフロー

### まだクラウド AI の方が強い

- 大規模コードベース横断の複雑なリファクタリング
- 10 ステップ超の長期推論チェーン
- 2025年8月以降の最新情報を要するタスク

---

## ローカル LLM 実行ツール

| ツール | 向いている人 | 特徴 |
| --- | --- | --- |
| <strong>Ollama</strong> | 開発者・日常利用 | CLI + OpenAI 互換 API、一命令デプロイ |
| <strong>LM Studio</strong> | 初心者・GUI が好き | 履歴管理、モデル比較が簡単 |
| <strong>llama.cpp</strong> | パワーユーザー・CPU 重視 | CPU 最適化が最強、量子化制御が細かい |
| <strong>MLX</strong> | Apple Silicon ユーザー | M シリーズで最速 |

---

## まとめ

- <strong>Gemma 4</strong> は 2026年4月時点で、ローカルで動かすなら第一候補だと思います。Apache 2.0・マルチモーダル・高性能と全部揃ってます
- <strong>8GB VRAM</strong> なら Qwen3.5-9B または Gemma 4 E4B、<strong>16GB</strong> なら Gemma 4 26B MoE、<strong>24GB</strong> なら Gemma 4 31B がいいと思います
- <strong>Llama 4 Scout</strong> は 10M トークンのコンテキストが魅力ですが、4bit でも約67GB あるので、家庭用の GPU 1枚では動かせません
- Claude・GPT-4o の代わりとしても、コード解説・テスト生成・要約あたりなら普通に使えるレベルです

---

## 参考リンク

- [Gemma 4 を Ollama でローカル起動して OpenClaw と接続する（別記事・実際に動かす手順）](<https://kt-tech.blog/blogs/gemma4-ollama-openclaw-local-setup>)
- [Gemma 4 - Google DeepMind](<https://deepmind.google/models/gemma/gemma-4/>)
- [Llama 4 - Meta AI](<https://ai.meta.com/blog/llama-4-multimodal-intelligence/>)
- [Qwen3.5 - GitHub](<https://github.com/QwenLM/Qwen3.5>)
- [Ollama 公式サイト](<https://ollama.com/>)
- [Hugging Face Open LLM Leaderboard](<https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard>)
