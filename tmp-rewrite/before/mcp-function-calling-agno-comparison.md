# 【学習メモ】MCP / Function Calling / Agno の違いと使い分け — 既存 Web サービスに外部ツール連携を入れるときの選択肢整理

- URL: https://kt-tech.blog/blogs/mcp-function-calling-agno-comparison
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-04-27
- 最終更新: 2026-12-06
- カテゴリ: 学習メモ
- タグ: MCP, Function Calling, Agno, LLM, Python

## この記事でわかること

- MCP / Function Calling / Agno は競合ではなく、レイヤーが違うという整理
- MCP は AI ではなく、LLM もツール選択も自分で持ち込む必要があるということ
- ユースケース別の選択指針（単一 API 連携なら Function Calling だけで十分）
- 公式 MCP Server の多くが stdio のみで、Web サービスからはそのまま使えないこと

## 前提

Function Calling API の基本的な理解と、Python / asyncio の基礎知識。

> <strong>概要</strong>: 既存のWebサービス（FastAPI + Azure OpenAI）に「外部APIを叩いて回答するLLM機能」を足すときに、MCP・Function Calling・Agno のどれを使うか結構迷いました。この3つの関係を整理して、どういうときにどれを選ぶかを実例ベースでまとめておきます。

## はじめに

社内の生成AIアプリに「外部の公開APIを叩いて、その結果をもとに回答する」機能を足すことになりました。要件を読んですぐ思い浮かんだのは下記の3つです。

- <strong>Function Calling</strong> をそのまま使う
- <strong>MCP (Model Context Protocol)</strong> を使う
- <strong>Agno</strong> などの Agent フレームワークを使う

名前は聞いたことあっても、「結局これって何が違うの？」「かぶってない？」ってなる方は多いと思います。実際に色々調べてみた結果、<strong>この3つは競合じゃなくて、レイヤーが違う</strong>ということが分かりました。この記事ではその関係と、用途ごとの使い分けを整理していきます。

---

## 3つの役割をざっくり言うと

結論から書くと、それぞれの担当はこんな感じです。

| 名前 | レイヤー | ざっくり何をするか |
| --- | --- | --- |
| <strong>Function Calling</strong> | LLM API の機能 | LLM が「このツールをこの引数で呼びたい」と JSON で返してくれる |
| <strong>MCP</strong> | プロトコル | 「LLM ↔ 外部ツール」のやり取りを標準化する仕様 |
| <strong>Agno</strong> | フレームワーク | LLM 呼び出し・ツール選択・状態管理などを束ねた高レベル抽象 |

図にするとこういう入れ子になります。

```javascript
┌──────────────────────────────────────────────────┐
│  Agno / LangChain (Agent フレームワーク)         │
│  ┌────────────────────────────────────────────┐  │
│  │  MCP (プロトコル仕様)                       │  │
│  │  ┌──────────────────────────────────────┐  │  │
│  │  │  Function Calling (LLM API の機能)   │  │  │
│  │  └──────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
```

外側ほど抽象度が高くて、内側ほど低レイヤーです。

## それぞれを掘り下げる

### Function Calling — LLM API の生の機能

Function Calling は OpenAI / Azure OpenAI の API が持っている機能そのものです。`tools=[...]` でツールのスキーマを渡すと、LLM が「このツールをこの引数で呼びたい」というメッセージ (`tool_calls`) を返してくれます。

```python
response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "東京の天気は？"}],
    tools=[{
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "指定都市の現在の天気を返す",
            "parameters": {
                "type": "object",
                "properties": {"city": {"type": "string"}},
                "required": ["city"],
            },
        },
    }],
)
```

ここで大事なのが、LLM 自身はツールを実行しないところです。<strong>「呼んでほしい」と返してくるだけ</strong>で、実行するのはアプリ側です。返ってきた `tool_calls` をパースして、対応する Python 関数を実行して、結果を `messages` に append してもう一回 LLM を呼ぶ。このループが「Function Calling Loop」と呼ばれてるやつです。

このレイヤーには「ツールがどこにあるか」「どう見つけるか」みたいな考え方はありません。全部アプリ側で `tools=[...]` を手書きで組み立てます。

### MCP — ツール側を標準化するプロトコル

Function Calling だけだと、ツールごとに「スキーマを書く」「実行する関数を書く」「結果を整形する」を毎回ベタ書きすることになります。アプリ A とアプリ B が同じ外部 API を呼びたくても、それぞれで同じことをやるはめになるんですよね。

そこで出てくるのが <strong>MCP (Model Context Protocol)</strong> です。MCP は Anthropic が作った「LLM とツール群をやり取りするためのプロトコルの仕様」です。

MCP では「ツール群」を <strong>MCP Server</strong> として外に切り出します。MCP Server が公開するのは下記です。

- `list_tools()` — 提供しているツールの一覧とスキーマを返す
- `call_tool(name, args)` — 名前と引数を渡すとツールを実行して結果を返す

クライアント側 (アプリ) は <strong>MCP Client</strong> として MCP Server に接続し、`list_tools()` で取ってきたスキーマをそのまま LLM の `tools=[...]` に渡せます。LLM が `tool_calls` を返してきたら、対応する `call_tool()` を呼ぶだけです。

```python
# 概念コード
async with mcp_client.connect("http://mcp-server:3001/mcp") as session:
    tools = await session.list_tools()  # スキーマを動的取得
    
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=messages,
        tools=convert_to_openai_format(tools),
    )
    
    for tool_call in response.choices[0].message.tool_calls:
        result = await session.call_tool(
            name=tool_call.function.name,
            arguments=json.loads(tool_call.function.arguments),
        )
        # 結果を messages に append して再度 LLM 呼び出し
```

<strong>ここ大事です</strong>: MCP は「LLM」ではありません。LLM の機能が入っているわけでも、ツールを選んでくれるわけでもないです。<strong>あくまで「ツールを公開するためのプロトコル」</strong>なので、ツールを選ぶのも LLM を呼ぶのも、引き続きアプリ (MCP Client) 側の仕事です。

MCP には大きく2つの通信方式があります。

| トランスポート | 接続方式 | 主なユースケース |
| --- | --- | --- |
| <strong>stdio</strong> | サーバーをサブプロセスとして起動し、標準入出力で通信 | Claude Desktop など「単一クライアントが MCP Server を独占的に起動」 |
| <strong>Streamable HTTP</strong> | HTTP/SSE で接続。複数クライアントが同じサーバーに接続可能 | Web サービスが MCP Server を共有する構成 |

GitHub に公開されている公式 MCP Server の多くは、<strong>Claude Desktop 想定で stdio しか実装されていません</strong>。これを Web サービスから使いたいなら、あとで書く `mcp-proxy` とかで HTTP に変換する必要があります。

### Agno — ツール選択と状態管理を抽象化するフレームワーク

Agno (旧 PhiData) は、Function Calling Loop や状態管理を高レベルな API で包んでくれるフレームワークです。LangChain や LlamaIndex の仲間みたいなものです。

```python
# 概念コード
from agno.agent import Agent
from agno.models.openai import OpenAIChat

agent = Agent(
    model=OpenAIChat(id="gpt-4o"),
    tools=[my_tool_1, my_tool_2],
    instructions="...",
)

response = agent.run("東京の天気は？")
```

これだけで Function Calling Loop も、ツールの実行も、結果を戻すところも全部やってくれます。MCP Server を `tools` として登録する機能もあります。

便利そうに見えるんですが、もちろんトレードオフもあります。

- <strong>Pro</strong>: ボイラープレートがめちゃくちゃ減ります。プロトタイピングや個人開発には向いてます。
- <strong>Con</strong>: 中のプロンプトや状態管理がブラックボックスになります。既存サービスのストリーミングやエラーハンドリングとは噛み合わないことが多いです。

---

## どういうときにどれを選ぶか

### ケース1: 既存の Web サービスに、特定の外部 API 連携を1つ追加したい

→ <strong>Function Calling だけで十分</strong>です。MCP も Agno もいりません。

外部 API のクライアントを Python で書いて、スキーマと一緒に `tools=[...]` に渡せば OK です。「ツールが動的に増えたり減ったりする」「他のアプリでも同じツールを使い回す」予定がないなら、MCP を挟むメリットはあまりないと思います。

### ケース2: 公式 MCP Server を既存 Web サービスから使いたい

→ <strong>MCP Client + Function Calling</strong> です。Agno はいりません。

例えば「政府機関や OSS コミュニティが公式の MCP Server を出している」「自分たちで同じものを作るのはもったいない」みたいなケースです。MCP Client として接続して、`list_tools()` で取ったスキーマを Function Calling で使います。

公式 MCP Server が <strong>stdio しかない</strong>場合は、`mcp-proxy` で包んで HTTP にして、サイドカーのコンテナとして置く構成が現実的かなと思います。

```mermaid
flowchart LR
    A["API Container<br/>(MCP Client)"] -- "HTTP" --> B["mcp-proxy<br/>(sidecar)"]
    B -- "stdio" --> C["公式 MCP Server<br/>(subprocess)"]
```

この構成の詳細は [別記事](<https://kt-tech.blog/blogs/claude-desktop-mcp-web-service-sidecar>) で書いてます。

### ケース3: 複数の独自ツールを管理し、新規 LLM アプリをゼロから作る

→ <strong>Agno (or LangChain / LlamaIndex)</strong> を検討してみてもいいと思います。

Agent のループ・状態管理・メモリとかを自前で書くと結構な量になるので、プロトタイプや MVP の段階ならフレームワークのありがたみは大きいです。ただ、本番で使えるかはまた別の話で、中のプロンプトが見えないのが後々つらくなりがちです。

### ケース4: 自分で MCP Server を作って公開したい

→ <strong>MCP SDK を使ってサーバーを実装</strong>します。これは「Function Calling」「Agno」とはまた別の話です。

いろんな LLM クライアント (Claude Desktop, Cursor, 自社アプリとか) からツールを使ってほしいなら、MCP Server として公開しておけば、どのクライアントからも同じインタフェースで使えます。

---

## 勘違いしやすいところ

- <strong>MCP = AI ではない</strong>: 「MCP Server を立てれば、適当に質問を投げるだけで AI がいい感じに答えてくれる」と思いがちなんですが、MCP はただの「ツール公開プロトコル」です。LLM は別で自分で用意して、Function Calling Loop も自分で回す必要があります。
- <strong>MCP Server に LLM は入っていない</strong>: ツール (関数) の集まりでしかありません。`call_tool("get_xxx", {...})` を呼ぶと、そのツールを実行して結果を返すだけです。質問の解釈・引数づくり・結果を文章にするのは全部 LLM 側 (= MCP Client 側) の仕事です。
- <strong>Function Calling と MCP は競合しない</strong>: MCP Client は中で Function Calling を使います。「MCP を入れたら Function Calling はいらない」ではなくて、「MCP は Function Calling の上にツール公開のレイヤーを足したもの」です。
- <strong>Agno を使えば MCP / Function Calling を意識しなくていい、わけではない</strong>: 包まれているだけで、中では同じことをやってます。デバッグするときは結局、生のレイヤーを分かってないとつらいです。
- <strong>「公式 MCP Server があるから使おう」はちょっと早い</strong>: OSS の MCP Server の多くは Claude Desktop 想定で stdio しかありません。Web サービスで使うなら、HTTP 化や同時接続の制御が別で必要になります。

## トラブルシューティング

### LLM がツールを呼んでくれない

- <strong>原因</strong>: ツールの `description` がふわっとしている / `parameters` の説明が足りない。
- <strong>対策</strong>: 「いつ呼ぶか」「引数の意味」を具体的に書きます。プロンプトに「○○の質問が来たらこのツールを使え」とはっきり書くのも効きます。

### ツール結果が長すぎて context overflow

- <strong>原因</strong>: 外部 API が大量のデータを返してくる。
- <strong>対策</strong>: ツールの結果を LLM に渡す前に、アプリ側で要約したり抜粋したりします。`MAX_TOOL_RESULT_CHARS` みたいな上限を決めて切り詰めるのが手っ取り早いです。

### MCP Server で同時実行が壊れる

- <strong>原因</strong>: MCP の `ClientSession` は1本の接続でステートを持つ通信です。複数のリクエストが同じセッションを使うとぶつかります。
- <strong>対策</strong>: `asyncio.Lock` で `call_tool` を直列にします。スループットが必要なら接続プールを作ります。

## 参考リンク

- [Model Context Protocol 公式ドキュメント](<https://modelcontextprotocol.io/>)
- [OpenAI Function Calling Guide](<https://platform.openai.com/docs/guides/function-calling>)
- [Agno (旧 PhiData) GitHub](<https://github.com/agno-agi/agno>)
- [mcp-proxy — stdio↔HTTP 変換](<https://github.com/sparfenyuk/mcp-proxy>)
- [Claude Desktop 想定の公式 MCP Server を Web サービスから使う（別記事）](<https://kt-tech.blog/blogs/claude-desktop-mcp-web-service-sidecar>)

## まとめ

- <strong>Function Calling</strong>: LLM API の生の機能です。アプリは `tool_calls` を受け取って自分で実行します。
- <strong>MCP</strong>: ツール側を標準化するプロトコルです。LLM の機能は持ってません。「外にツール群を公開する」「人が作ったツール群を取り込む」ためのものです。
- <strong>Agno</strong>: Function Calling Loop や状態管理を包んでくれる高レベルなフレームワークです。プロトタイプ向きです。
- 3つは <strong>競合じゃなくてレイヤーが違う</strong>だけです。Agno の中に MCP があって、MCP の中に Function Calling がある、という関係です。
- 既存のサービスに「特定の API 連携を足す」くらいなら Function Calling で十分です。<strong>「公式の MCP Server を使い回したい」「自分でツール群を公開したい」ときに MCP を選ぶ</strong>、くらいの感覚でいいと思います。
- フレームワークを入れるときは、「中が見えなくなるコスト」は頭の片隅に置いておいた方がいいです。
