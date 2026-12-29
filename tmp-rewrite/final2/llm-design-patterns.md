# 【実践】LLM活用における4つの設計パターン - 大規模テキスト処理の課題と解決策

- URL: https://kt-tech.blog/blogs/llm-design-patterns
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: LLM, Python

## この記事でわかること

- 入力を先頭から切り捨てる「圧縮」をやめ、コンテキスト長から分割幅を動的に計算する方法
- 文字数↔トークン数の係数を推測で置くとコンテキスト超過が必発することと、tiktoken での実測手順
- 出力が毎回同じ長さに収束する原因と、セクション分割生成での対処
- 引用マーカーを強制して、出力を元文書と突き合わせられる状態にする設計

## 前提

Python で LLM の API（OpenAI / Azure OpenAI など）を叩いたことがあること。トークンとコンテキストウィンドウの概念を知っていると読みやすいです。

> **ポイント**
>
> LLM（大規模言語モデル）を使ったドキュメント処理システムを作っていてぶつかった課題と、その解決策を4つの設計パターンにまとめてみました。
>
> 入力制限をどう乗り越えるか、出力の質をどう上げるか、ハルシネーションをどう防ぐかあたりを、実装例と一緒に書いています。

## はじめに

LLMを使ったドキュメント処理システムを作っていると、「入力が長すぎて処理できない」「出力が毎回同じくらいの長さになる」「LLMが嘘をつく」みたいな問題に割とすぐぶつかります。

下記の4つは、実際のプロジェクトで使った対処の仕方です。特定のプロジェクトには依存しないので、LLMを使うシステムなら大体どこでも使えると思います。

---

## 1. Semantic Map-Reduce パターン

> **注意**
>
> 大量のテキストを意味のまとまりで分けて、バッチごとに処理してから最後にまとめるやり方

### 課題: 入力の切り捨てで情報が消える

LLMには入力トークン数の制限があります。大量のドキュメントを処理するとき、下記みたいなコードを結構見かけます。

```python
# よくある問題のあるコード
combined_content = all_documents[:8000]  # 8000文字以降は完全に消失
```

圧縮しているつもりでも、実際はデータを捨ててるだけなんですよね。8000文字より後ろの情報はまるごと消えるので、大事な内容が後半にあったら完全にアウトです。

### 解決策: 3ステップの Map-Reduce

<strong>Step 1: 動的トークン分割</strong>

ハードコードの上限をやめて、モデルのコンテキストウィンドウから動的に計算するようにします。

```python
MAX_CONTEXT_TOKENS = 128000
PROMPT_OVERHEAD = 3000
RESPONSE_TOKENS = 16384
SAFETY_MARGIN = 0.8

# 日本語は 1 トークン ≒ 1 文字強。o200k_base(GPT-4o) の実測で 1.15〜1.4 文字/トークン、
# cl100k_base だと 0.69〜1.10 文字/トークン。安全側に倒して 1.0 で見積もる。
JP_CHARS_PER_TOKEN = 1.0

def calculate_max_chars(num_sections: int = 1) -> int:
    """利用可能なトークン数から最大文字数を動的に計算"""
    available = (MAX_CONTEXT_TOKENS - PROMPT_OVERHEAD - RESPONSE_TOKENS) * SAFETY_MARGIN
    return int(available * JP_CHARS_PER_TOKEN / num_sections)
```

> **重要**
>
> <strong>文字数 ↔ トークン数の係数は、勘で置かないでください。</strong> 日本語は 1 トークン ≒ 1 文字強で、3 倍ではありません。tiktoken での実測値は、`o200k_base`（GPT-4o / GPT-4o-mini）で技術文書 1.32 文字/トークン、仕様書風 1.38、ひらがな主体 1.21、漢字熟語主体 1.15。`cl100k_base` ではさらに厳しく 0.69〜1.10 文字/トークンです。
>
> ここを 3.0 にすると 2〜2.6 倍も多く見積もることになって、ほぼ確実にコンテキストを超えます。

係数は、自分のコーパスで一回測ってから決めるのがおすすめです。

```python
import tiktoken

enc = tiktoken.get_encoding("o200k_base")  # GPT-4o 系。GPT-4 / GPT-3.5 系は cl100k_base
chars = sum(len(t) for t in sample_texts)
tokens = sum(len(enc.encode(t)) for t in sample_texts)
print(f"{chars / tokens:.2f} 文字/トークン")  # この実測値以下を JP_CHARS_PER_TOKEN にする
```

<strong>Step 2: 引用マーカーベースの重複排除</strong>

分けて処理すると、同じ内容がいくつかのバッチに入ってしまうことがあります。なので引用マーカー（出典情報）をキーにして、重複を見つけて消します。

- 同一ソース・同一行番号の内容は1つにまとめる
- マーカーなしコンテンツはハッシュ値で重複検出

<strong>Step 3: セマンティッククラスタリング</strong>

Embedding APIでコンテンツをベクトル化して、似ているもの同士を同じバッチにまとめます。関連する情報が同じ文脈で処理されるので、LLMの理解の精度が上がります。

### 効果

| 指標 | Before | After |
| --- | --- | --- |
| 入力制限 | 8,000〜15,000文字 | 約87,000文字 |
| 情報保持率 | 5-20% | 70-100% |

---

## 2. 出力収束問題の解決パターン

> **注意**
>
> 入力の情報量に関係なく、LLMの出力が毎回同じくらいの長さに落ち着いてしまう問題への対策

### 課題: 出力の上限で情報が削られる

改善したあとも、なぜか出力が毎回50-70行くらいに収まってしまう問題が起きました(う〜ん謎)。原因を追ってみると下記でした。

```text
max_tokens: 4096（出力制限）
÷ 3セクション（要件/仕様/設計を一括生成）
= 各セクション約1300トークン（50-70行）
```

出力の上限に収まるように、LLMが情報を削っていたんですよね。

### 解決策

<strong>1. 出力トークン制限の拡張</strong>

```python
# Before
max_tokens = 4096

# After（モデルの最大出力を活用）
max_tokens = 16384
```

<strong>2. プロンプトでの明示的な指示</strong>

> 【最重要ルール - 情報保持】
> ・すべての技術情報を漏れなく含めてください。省略は禁止です。
> ・「整理」とは重複削除と構造化のみを意味します。要約・圧縮は行わないでください。
> ・テーブルの行数を減らさないでください。

<strong>3. セクション分割生成</strong>

複数のセクションをまとめて生成するのをやめて、セクションごとに別々に生成します。

```python
# 各セクションが独立して最大トークン数を使用可能
requirements = generate_section("requirements", max_tokens=16384)
specifications = generate_section("specifications", max_tokens=16384)
design = generate_section("design", max_tokens=16384)
```

### 効果

| 指標 | Before | After |
| --- | --- | --- |
| 平均出力行数 | 50-70行 | 100-200行 |
| 引用マーカー数 | 511件 | 1,431件（+180%） |

---

## 3. 品質保証パターン（ハルシネーション防止）

> **注意**
>
> 引用マーカーを必ず付けさせるのと、はっきりした禁止ルールで、嘘や捏造を防ぐ

### 課題: LLMの「補完」傾向

LLMは渡された情報を「補完」しようとするクセがあって、元のドキュメントにない情報を作ってしまう（ハルシネーション）ことがあります。技術ドキュメントでこれをやられると致命的です。

### 解決策

<strong>1. 引用マーカーの強制</strong>

技術的な情報には、全部出典を付けさせます。

```text
【出力ルール】
すべての技術的な記述には引用マーカーを付与してください。
形式: [元ファイル:ファイル名.md:行n]

例:
- 最大速度は100km/hです。[元ファイル:仕様書.md:行42]
```

<strong>2. プロンプトでの明確な禁止</strong>

> 【最重要原則】
> 1. 嘘をつかない: 元文書に記載のない情報を捏造しないでください
> 2. 推測を書かない: 「〜と思われる」「おそらく〜」は禁止
> 3. 理由は出典がある場合のみ: 根拠が元文書にない場合は理由を書かない

<strong>3. 検証可能性の確保</strong>

引用マーカーがあれば、出力と元の文書を突き合わせて自動でチェックできます。

```python
def verify_output(output: str, source_docs: dict) -> list[str]:
    """引用マーカーと元文書を照合して検証"""
    markers = parse_citation_markers(output)
    errors = []
    for marker in markers:
        if not exists_in_source(marker, source_docs):
            errors.append(f"検証失敗: {marker}")
    return errors
```

---

## 4. 整合性チェックパターン

> **注意**
>
> 静的解析とLLMの出力がズレていたら見つけて、ユーザーに警告する仕組み

### 課題: 解析手法間の乖離

コード解析だと、静的解析ツールとLLMの解析結果が食い違うことがあります。たとえば下記みたいな感じです。

- 静的解析: 「関数数: 0」
- LLM出力: 「13個の関数仕様を生成」

このズレは、C++のマクロやテンプレートみたいに、静的解析が苦手なパターンで起きます。

### 解決策: 自動整合性チェック

```python
@dataclass
class ConsistencyCheck:
    is_consistent: bool = True
    warnings: list[str] = field(default_factory=list)
    static_function_count: int = 0
    llm_function_count: int = 0

def check_consistency(static_result, llm_result) -> ConsistencyCheck:
    check = ConsistencyCheck()
    check.static_function_count = static_result.function_count
    check.llm_function_count = count_functions_in_llm_output(llm_result)
    
    # 50%以上の乖離で警告
    if check.static_function_count > 0:
        diff_rate = abs(check.llm_function_count - check.static_function_count) / check.static_function_count
        if diff_rate > 0.5:
            check.warnings.append(
                f"静的解析({check.static_function_count}個)とLLM出力({check.llm_function_count}個)に乖離があります"
            )
            check.is_consistent = False
    elif check.llm_function_count > 0:
        # 静的解析が0個なのに、LLMが関数を出しているとき
        check.warnings.append(
            f"静的解析で関数が検出されませんでしたが、LLMが{check.llm_function_count}個の関数仕様を生成しました"
        )
        check.is_consistent = False
    
    return check
```

<strong>警告の可視化</strong>

ドキュメントの頭に警告を出して、ユーザーに気づいてもらいます。

> ⚠️ 注意: 以下の整合性警告が検出されました:
> ・静的解析で関数が検出されませんでしたが、LLMが13個の関数仕様を生成しました。
> ・マクロやテンプレートによる関数定義の可能性があります。

---

## まとめ

| パターン | 解決する課題 | キーポイント |
| --- | --- | --- |
| Semantic Map-Reduce | 入力制限による情報損失 | 動的分割 + クラスタリング |
| 出力収束対策 | 出力の固定サイズ化 | トークン拡張 + プロンプト強化 |
| 品質保証 | ハルシネーション | 引用マーカー + 明示的禁止 |
| 整合性チェック | 解析手法間の乖離 | 自動比較 + 警告可視化 |

このあたりのパターンは組み合わせて使うと、かなり安定したLLMのシステムが作れると思います。特に入力制限と出力の質は、LLMのアプリならどこでもぶつかる話なので、参考になれば嬉しいです！

---

## 参考情報

- 使用モデル: GPT-4o / GPT-4o-mini（Azure OpenAI）
- トークナイザ: o200k_base（tiktoken）
- コンテキストウィンドウ: 128Kトークン
- Embedding: text-embedding-ada-002
