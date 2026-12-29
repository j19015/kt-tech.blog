# 【設計】Claude Desktop 想定の公式 MCP Server を Web サービスから使う — サイドカー構成と adaptation pattern

- URL: https://kt-tech.blog/blogs/claude-desktop-mcp-web-service-sidecar
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-04-27
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: MCP, FastAPI, Function Calling, AWS, Docker, Python, LLM

## この記事でわかること

- Claude Desktop 想定の stdio 専用 MCP Server を、mcp-proxy で HTTP 化してサイドカーに置く構成
- MCP の ClientSession が同時呼び出しで壊れる問題と、Lock での直列化
- Web では意味をなさないツール引数（ファイル保存等）をコード側で潰す必要性
- ツール結果でコンテキストを埋めないための上限制御と、切り詰めを LLM に伝える工夫
- Feature Flag を 3 変数連動させて、OFF 時に既存挙動を完全維持する設計

## 前提

Python + FastAPI で Function Calling を使ったことがあり、asyncio の基礎があること。例は AWS ECS Fargate 上の構成ですが、サイドカーの考え方は他の基盤でも同じです。

> <strong>概要</strong>: 国土交通省が公開している地理空間 MCP Server を、業務用の AI チャットボットの裏で使うために、サイドカーのコンテナとして組み込んだときの記録です。Claude Desktop 想定で配られている公式 MCP を Web サービスで動かすのに必要だった adaptation を、5 つに分けてまとめておきます。

## はじめに

業務用の AI チャットボットで「不動産情報や地理空間データを、普通の会話の中で参照させたい」という要件があって、国土交通省が α 版で公開している地理空間 MCP Server (`chirikuuka/mlit-geospatial-mcp`) を組み込む案件を検討しました。

最初は「公式の MCP を入れれば、AI が裏でいい感じに使ってくれるでしょ」と正直かなり楽観的に考えてました。ところが実際に手を動かしてみると、<strong>MCP Server は Claude Desktop 想定で作られた stdio 専用の subprocess</strong> で、サーバーサイドの Web サービスから使うには色々と手を入れる必要がありました...。この記事は、そのときの実装パターンと判断したポイントをまとめたものです。

## MCP Server を Web サービスで使う時の構造的な課題

### MCP Server は AI じゃなくてツール棚

まず勘違いしやすいところなんですが、MCP Server は AI ではありません。<strong>LLM が呼べるツールの集まり (= 棚) を、決まったプロトコルで出してくれる箱</strong>でしかないです。「普通に質問したら勝手にいい感じに答えてくれる」のは LLM 側の仕事で、MCP Server は、その LLM が `tools/list` でツール一覧を取って、`tools/call` でツールを呼ぶための薄い層を用意しているだけです。

なので、Web サービスから MCP を使うなら「ユーザーの文章を理解して、どの MCP ツールをどう呼ぶか LLM に決めさせて、結果を整えてまた LLM に戻す」という流れを自分で書かないといけません。

### Claude Desktop 前提の作りになっている

世の中に出回っている MCP Server の多くは Claude Desktop / IDE プラグイン (Cursor など) を想定して作られていて、下記のような前提が暗黙に入ってます。

- <strong>stdio トランスポート専用</strong>: ホスト (Claude Desktop) が subprocess として起動する想定
- <strong>同時接続は 1 つだけ</strong>: 1 ユーザーの 1 セッションを前提にした単一 client
- <strong>対話的な確認フロー</strong>: 「ファイル保存しますか？」のようにユーザーに聞き返す挙動
- <strong>ローカルファイルシステム前提</strong>: 取得結果を `output_dir` に保存する機能

業務用の Web サービスでこれをそのまま使うと、ユーザーが答えようのない確認ループにハマったり、コンテナの中に意味のないファイルが書き出されたり、複数ユーザーが同時にアクセスして session が混線したりします。

## サイドカー構成での組み込み方

### 全体アーキテクチャ

MCP Server を ECS タスクの中にサイドカーのコンテナとして同居させて、メインの FastAPI アプリから `localhost` で HTTP 接続する構成にしました。

```mermaid
flowchart TD
    subgraph ECS["ECS Task (1つの論理単位)"]
        subgraph API["① api コンテナ (FastAPI)"]
            direction TB
            MS["MessageService<br/>(chitchat / KB / 地理空間 ルーティング)"]
            RS["ReinfolibService"]
            CS["MCP ClientSession<br/>(lifespan で1本維持)"]
            MS --> RS --> CS
        end
        subgraph SIDECAR["② reinfolib-mcp コンテナ"]
            direction TB
            PROXY["mcp-proxy<br/>(stdio↔HTTP 変換)"]
            SERVER["chirikuuka/mlit-geospatial-mcp<br/>(Python)"]
            PROXY --> SERVER
        end
        CS -- "localhost:3001/mcp (HTTP)" --> PROXY
    end
    SERVER -- "HTTPS" --> EXT["外部 API<br/>(国交省 reinfolib)"]
```

この構成のいいところは下記です。

- <strong>プロセスが分かれる</strong>: MCP Server が落ちても api は無事で、ECS が片方だけ再起動してくれる
- `localhost`<strong> 通信</strong>: 認証いらず、レイテンシも小さく、ネットワークにも出ない
- <strong>今の運用にそのまま乗る</strong>: ECS のタスク定義に containerDefinitions を 1 つ足すだけで、普通の ECS 運用に組み込める

### stdio → HTTP 化（mcp-proxy）

公式 MCP Server は stdio 専用なので、そのままだとサイドカーで HTTP 公開できません。`mcp-proxy` という OSS が stdio ↔ HTTP / SSE の変換をやってくれるので、これを Dockerfile で一緒に入れます。

```docker
FROM python:3.10-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      git build-essential libgeos-dev libproj-dev \
 && rm -rf /var/lib/apt/lists/*

# mcp-proxy は MCP 本体とは独立した依存なので先に入れてレイヤキャッシュを効かせる
RUN pip install --no-cache-dir mcp-proxy

# 公式 MCP Server を固定 SHA で取得（α版のため予告なき変更に防御）
ARG MCP_COMMIT_SHA=eaf3592c9d1e3c10b294fd4218a32a8ab806ed2c
WORKDIR /opt/mcp
RUN git clone https://github.com/chirikuuka/mlit-geospatial-mcp.git . \
 && git checkout "${MCP_COMMIT_SHA}" \
 && pip install --no-cache-dir -r requirements.txt

WORKDIR /opt/mcp/src
EXPOSE 3001

# stdio で動く本体を Streamable HTTP として公開する。
# --pass-environment でコンテナ env を subprocess (chirikuuka 本体) に継承させる。
CMD ["mcp-proxy", "--transport", "streamablehttp", \
     "--port", "3001", "--host", "0.0.0.0", \
     "--pass-environment", \
     "--", "python", "server.py"]
```

ここで地味に重要なのが `--pass-environment` です。これがないと API キーなどの環境変数が subprocess に渡らず、401 が返ってきます。

### docker-compose / ECS task-definition

ローカルの docker-compose と本番の ECS で、同じ Dockerfile を別の起動方法で使います。

ローカル (`docker-compose.yml`):

```yaml
services:
  app:
    environment:
      # Docker network ではサービス名で名前解決するので reinfolib-mcp:3001 で届く
      REINFOLIB_MCP_URL: http://reinfolib-mcp:3001/mcp
    depends_on:
      reinfolib-mcp:
        condition: service_started
        required: false  # profile mcp 未指定時に sidecar 不在でも起動可

  reinfolib-mcp:
    profiles: ["mcp"]    # COMPOSE_PROFILES=mcp が指定された時だけ起動
    build: ../reinfolib-mcp-sidecar
    environment:
      LIBRARY_API_KEY: ${REINFOLIB_API_KEY}
    ports:
      - "3001:3001"
```

対応する ECS task-definition (`task-definition.json`):

```json
{
  "containerDefinitions": [
    {
      "name": "api",
      "environment": [{ "name": "ENABLE_REINFOLIB_MCP", "value": "true" }],
      "dependsOn": [{ "containerName": "reinfolib-mcp", "condition": "START" }]
    },
    {
      "name": "reinfolib-mcp",
      "essential": false,
      "image": "...:reinfolib-mcp-sidecar",
      "secrets": [{ "name": "LIBRARY_API_KEY", "valueFrom": "/.../REINFOLIB_API_KEY" }],
      "portMappings": [{ "containerPort": 3001 }]
    }
  ]
}
```

Fargate の awsvpc ネットワークだと同じタスク内のコンテナが ENI を共有するので、api からは `http://localhost:3001/mcp` でサイドカーに届きます。docker-compose はネットワークが別なので、サービス名 (`reinfolib-mcp`) で解決します。env のデフォルトは ECS 向けの値 (`localhost`) にしておいて、ローカルだけ docker-compose で上書きしてます。

## Web サービスで動かすために手を入れた 5 つのポイント

ここからが本題です。Claude Desktop 専用の MCP Server を「業務の Web サービスでもちゃんと動く形」に包むのに必要だった処理を、5 つに分けて書いていきます。

### 1. Function Calling のループを自前で書く

MCP Server を入れても、文章 → ツール選択 → 結果の整形 → 文章で返す、の流れは LLM 側 (= 自分たちのコード) でやる必要があります。OpenAI SDK の `tools=` に MCP から取ってきたツール一覧を流し込んで、`tool_choice="auto"` で LLM に判断させて、tool_calls が返ってきたら MCP に call_tool して結果を messages に積み直す、というよくある loop を回します。

```python
async def _run_tool_iterations(self, messages):
    tool_schemas = cast(list[ChatCompletionToolParam], self._tool_schemas)
    for _ in range(_MAX_TOOL_ITERATIONS):
        response = await self._openai.chat.completions.create(
            model=_MODEL, temperature=0,
            messages=messages, tools=tool_schemas, tool_choice="auto",
        )
        msg = response.choices[0].message
        if not msg.tool_calls:
            return  # ツール呼び出し終わり、最終応答へ
        function_calls = [tc for tc in msg.tool_calls if tc.type == "function"]
        messages.append(self._build_assistant_message(msg, function_calls))
        for tc in function_calls:
            await self._execute_tool_call(tc, messages)
```

ループ上限 (`_MAX_TOOL_ITERATIONS = 8`) は、target_apis を分けて何回も呼ぶような質問でも途中で止まらないように持たせてます。

### 2. 同時並行性は asyncio.Lock で直列化

ここが意外とハマったところです。MCP Streamable HTTP の `ClientSession` は、同じ session で `call_tool` を同時にいくつも走らせると JSON-RPC の ID がぶつかって壊れます。

FastAPI は asyncio でたくさんのリクエストを並行に捰くので、何人かが同時に質問すると同じ session を取り合うことになります。そこで MCP のセッションはシングルトンで共有しつつ、`call_tool` の入口に `asyncio.Lock` を置いて直列にしました。

```python
class ReinfolibService:
    def __init__(self) -> None:
        self._session: ClientSession | None = None
        # MCP ClientSession は同時 call_tool 非対応。
        # 複数の FastAPI リクエストが同一 session を奪い合うのを防ぐ
        self._call_lock = asyncio.Lock()

    async def _invoke_tool(self, name, arguments):
        async with self._call_lock:
            result = await self._session.call_tool(name, arguments)
        return _serialize_mcp_result(result.content)
```

本番で同時アクセスが増えてレイテンシが気になってきたら、session pool にしたり sidecar を別タスクに切り出したりして横に広げる手はあると思います。stg くらいなら Lock で十分でした。

### 3. ファイル保存パラメータの強制無効化

公式 MCP のツールには `save_file` (取得結果をローカルに GeoJSON で保存するか) と `output_dir` (保存先パス) というパラメータがあります。これは Claude Desktop で「ユーザーの PC のダウンロードフォルダに保存する」ための機能なんですが、Web のチャットだと下記の問題があります。

- そもそもサーバー側にファイルを保存しても意味がない
- LLM が `save_file=null` を渡すと MCP が「保存しますか？」と聞き返してくるんですが、Web だとユーザーが答える手段がないので無限ループになる

なので backend 側で<strong>問答無用で上書き</strong>する sanitizer を挟みます。

```python
_FORCED_TOOL_ARGS: dict[str, object] = {"save_file": False}
_DROPPED_TOOL_ARGS: tuple[str, ...] = ("output_dir",)

def _sanitize_tool_args(args: dict) -> dict:
    for key in _DROPPED_TOOL_ARGS:
        args.pop(key, None)
    args.update(_FORCED_TOOL_ARGS)  # LLM が指定しても必ず False で上書き
    return args
```

プロンプト側でも `save_file=false で必ず呼ぶこと` と書いてはいるんですが、LLM が `null` を返してきて upsert で打ち消されないケースがあったので、コード側で強制するしかありませんでした。プロンプトとコードの二重で守っておくのが安全です。

### 4. tool 結果サイズの上限制御

LLM のコンテキスト長には限りがあります (gpt-4o で 128k トークン)。MCP の tool 結果はそのまま messages に積まれていくので、数十 KB の GeoJSON がいくつか返ってくると一発で溢れます。`tool_choice=auto` でループするので、1 回でも大きいのが来ると 2 回目以降はまず超えます。

`_serialize_mcp_result` で、ツールの結果ごとに文字数の上限を決めて切り詰めます。

```python
_MAX_TOOL_RESULT_CHARS = 15000  # ~5000 token 程度

def _serialize_mcp_result(content: list) -> str:
    texts = [c.text for c in content if getattr(c, "text", None)]
    serialized = "\n".join(texts)
    if len(serialized) > _MAX_TOOL_RESULT_CHARS:
        serialized = (
            serialized[:_MAX_TOOL_RESULT_CHARS]
            + '..."__truncated_by_char_limit__"'
        )
    return serialized
```

切り詰め時に末尾マーカー `__truncated_by_char_limit__` を残しておくと、LLM が「全部のデータは取れてない」と気づいて、回答に一言断りを入れてくれます。地味にありがたいです。

### 5. シングルトン + lifespan で MCP セッション維持

MCP セッションの初期化 (`session.initialize()` + `tools/list`) は数百 ms かかります。これをリクエストのたびに張り直すとレイテンシが上乗せされてつらいので、FastAPI の lifespan で起動時に 1 本だけ張って、全リクエストで共有します。

```python
# reinfolib_service.py
_SINGLETON = ReinfolibService()  # モジュールロード時に 1 つだけ作る

def get_reinfolib_service() -> ReinfolibService:
    return _SINGLETON
```

```python
# main.py
@asynccontextmanager
async def lifespan(_app: FastAPI):
    service = None
    if env.ENABLE_REINFOLIB_MCP:
        service = get_reinfolib_service()
        try:
            await service.startup()  # MCP セッション確立 + tools/list
        except Exception as e:
            logger.error(f"MCP 起動失敗（機能無効で起動継続）: {e}")
            service = None
    yield
    if service is not None:
        await service.shutdown()

app = FastAPI(lifespan=lifespan)
```

MCP につながらなかったときは機能だけ OFF にして backend 自体は起動を続ける、という graceful degradation も入れてます。MCP のサイドカーが起動に失敗しても、地理空間以外の質問には普通に答えられます。

## Feature Flag を 3 つセットにして安全に出す

stg では有効、prd では無効のまま運用したかったので、3 つの環境変数を「セットで」設定する形にしました。

| 環境変数 | 役割 |
| --- | --- |
| `ENABLE_REINFOLIB_MCP` | backend が MCP に接続するか (true/false) |
| `REINFOLIB_API_KEY` | 国交省 API キー |
| `COMPOSE_PROFILES` | docker-compose の profile 指定 (`mcp` でサイドカー起動) |

3 つ揃って初めて MCP が有効になる作りで、どれか欠けても他の挙動には影響しません。あと、Intent Analyzer のプロンプトの分類カテゴリも Feature Flag で切り替えてます。

```python
def _build_system_prompt() -> str:
    if env.ENABLE_REINFOLIB_MCP:
        sections = [_BASE_PROMPT, _GEOSPATIAL_PROMPT_ADDITION]
        candidates = ["person_query", "branch_query", "geospatial_query",
                      "knowledge_query", "chitchat"]
    else:
        sections = [_BASE_PROMPT]  # 元のままに完全一致
        candidates = ["person_query", "branch_query",
                      "knowledge_query", "chitchat"]
    ...
```

Flag OFF 時のプロンプトが既存実装と bit-exact で一致することは、念のためテストスクリプトで `assert ORIGINAL == _build_system_prompt()` を回して確かめました。MCP を無効にしたときは、既存のルート (chitchat / KB 検索) の挙動がそのまま残ります。

## 確かめ方: 全 API を順番に呼ぶスクリプト

MCP Server がどの API でデータを返して、どれで返さないのかを知りたかったので、`mcp` の Python SDK で全 API を直接呼んで結果を分ける検証スクリプトを書きました。

```python
import asyncio, json
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

LAT, LON = 35.6580, 139.7016  # 渋谷駅

async def test_one(session, api_id: int):
    args = {"lat": LAT, "lon": LON, "target_apis": [api_id], "save_file": False}
    result = await session.call_tool("get_multi_api", args)
    text = "\n".join(getattr(c, "text", "") for c in result.content)
    data = json.loads(text)
    api_results = data.get("data", {}).get("api_results", [])
    feature_count = sum(
        len(r.get("data", {}).get("features", []))
        for r in api_results if isinstance(r, dict)
    )
    return feature_count

async def main():
    async with streamablehttp_client("http://localhost:3001/mcp") as (r, w, _):
        async with ClientSession(r, w) as session:
            await session.initialize()
            for api_id in range(1, 31):
                count = await test_one(session, api_id)
                print(f"API {api_id:2d} → features={count}")
```

これを回して「データが返る API」「座標の周りに何もなくて 0 件の API」を分けておくと、Intent Analyzer のプロンプトを書くときにかなり書きやすくなります。今回は「市区町村全体の集計は取れなくて、点で検索する前提」という MCP 側の制約に早めに気づけました。

## Tips

- <strong>公式 MCP は SHA で固定する</strong>: α 版 / 開発初期の MCP は破壊的変更がよく入ります。`Dockerfile` の `ARG MCP_COMMIT_SHA` で固定しておけば、サイドカーの挙動がいきなり変わるのを防げます
- <strong>mcp-proxy の </strong><strong>`--pass-environment`</strong><strong> を忘れない</strong>: subprocess に環境変数が引き継がれないと API キーが届かず 401 になります
- <strong>Streamable HTTP のセッション管理</strong>: ClientSession は状態を持つので、`AsyncExitStack` で `__aenter__` / `__aexit__` をまとめて管理しておくと楽です
- <strong>タスク定義の dependsOn</strong>: api コンテナの `dependsOn: { containerName: "sidecar", condition: "START" }` を入れておかないと、起動の順番次第で MCP の接続失敗から始まります
- <strong>Intent Analyzer のプロンプトと MCP のツールの範囲を揃える</strong>: プロンプトに「市場データのみ」と書いてあると、施設検索や災害リスクの質問が geospatial_query に振り分けられず、MCP が使われません

## トラブルシューティング

### 401 Unauthorized が返ってくる

→ mcp-proxy の `--pass-environment` の指定漏れです。コンテナの env に API キーがあっても、subprocess まで届いていません。

### 「ファイル保存しますか？」とユーザーに聞き返してくる

→ MCP ツールに `save_file=false` が渡っていません。プロンプトだけだと LLM が `null` で打ち消してくることがあるので、コード側の sanitizer で強制的に上書きします。

### context length exceeded エラー

→ tool の結果が大きすぎます。`_MAX_TOOL_RESULT_CHARS` で切り詰めます。1 回の質問で target_apis をいくつも呼ぶケースは特に気をつけてください。

### 同時アクセスでレスポンスが壊れる

→ MCP ClientSession を同時に呼んで JSON-RPC が混線してます。`asyncio.Lock` で `call_tool` を直列にします。

## 参考リンク

- [Model Context Protocol 公式](<https://modelcontextprotocol.io/>)
- [mcp-proxy (sparfenyuk)](<https://github.com/sparfenyuk/mcp-proxy>)
- [国交省 地理空間 MCP Server (chirikuuka)](<https://github.com/chirikuuka/mlit-geospatial-mcp>)
- [不動産情報ライブラリ API](<https://www.reinfolib.mlit.go.jp/>)
- [OpenAI Function Calling](<https://platform.openai.com/docs/guides/function-calling>)

## まとめ

- MCP Server は AI じゃなくて「ツール棚」。Function Calling の流れは自分で書く
- Claude Desktop 専用 MCP を Web サービスで使うには <strong>stdio→HTTP 化 + adaptation</strong> がいる
- 同時アクセス対策、ツール引数の sanitizer、結果サイズの制御、セッションの維持は最初から設計に入れておく
- Feature Flag は 3 つセットにして、OFF のときは今までの挙動が bit-exact で残るようにする
- 「公式 MCP を使えば全部いい感じ」ではなくて、<strong>業務向けの adaptation コードを書く前提</strong>で考えておく

MCP のプロトコル自体はいい抽象化だと思うんですが、Claude Desktop / IDE 前提のエコシステムをそのまま業務のサービスに持ち込むと、噛み合わないところが結構あります。今回みたいに「サイドカー + adaptation 層」で薄く包むパターンを 1 つ持っておくと、似たような MCP を別のプロジェクトに入れるときにも使い回しやすいかなと思います。
