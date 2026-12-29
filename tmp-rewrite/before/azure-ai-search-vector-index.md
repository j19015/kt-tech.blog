# 【実装】Azure AI Searchでベクトル検索対応インデックスを作成・移行する方法

- URL: https://kt-tech.blog/blogs/azure-ai-search-vector-index
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-01
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Python

## この記事でわかること

- Azure AI Search で Vectorizer 付きインデックスを作る Python の実装例
- キーワード検索だけのインデックスからハイブリッド検索に乗り換える手順
- VectorizedQuery と VectorizableTextQuery の違い（ベクトル化をどちらがやるか）
- ドキュメントをレイヤー別インデックスに分ける設計

## 前提

Azure AI Search リソースと、Azure OpenAI で embeddings モデル（text-embedding-3-small 等）がデプロイ済みであること。Python 3.10 以上と azure-search-documents を使います。

> **メモ**
>
> Azure AI Searchのインデックスをベクトル検索（Vectorizer）対応に移して、ハイブリッド検索できるようにしたときの手順です。

## はじめに

RAGシステムの検索精度を上げたくて、Azure AI Searchのインデックスをキーワード検索だけの状態から、ハイブリッド検索（キーワード + ベクトル）に移しました。この記事ではその手順と、気をつけるところをまとめておきます。

---

## 背景: なぜVectorizer対応が必要だったか

最初はキーワード検索だけのインデックスでRAGを作っていたんですが、下記の問題がありました。

1. 専門用語や表記揺れに弱い — 「エラーハンドリング」で検索しても「例外処理」のドキュメントが引っかからない(言ってることは同じなのに...)
1. 意味的に近いドキュメントが取れない — キーワードが一致しないと検索結果に入ってこない
1. ハイブリッド検索を行うにはVectorizedQueryを送る必要があるが、インデックス側にVectorizerが設定されていないとベクトルフィールドが正しく機能しない

## 移行手順

### Step 1: 旧インデックスの削除

まず、Vectorizerなしで作った旧インデックスを消します。他のインデックスをうっかり消さないように、消す対象は名前で明示しておきます。

```python
from azure.search.documents.indexes import SearchIndexClient
from azure.core.credentials import AzureKeyCredential

client = SearchIndexClient(
    endpoint="[ENDPOINT]",
    credential=AzureKeyCredential("[API_KEY]")
)

# 削除対象のインデックス名を明示的にリストアップ
target_indexes = [
    "myapp_basic_knowledge_20260131",
    "myapp_requirements_definition_20260131",
    "myapp_specification_20260131",
    "myapp_detailed_design_20260131",
]

for name in target_indexes:
    client.delete_index(name)
    print(f"Deleted: {name}")
```

> **重要**
>
> 消す前に、既存のインデックス一覧は必ず見ておいてください。消す対象以外が混ざっていたら大惨事です。`list_indexes()` で全インデックスを一覧できます。

### Step 2: Vectorizer付きインデックスの作成

新しいインデックスにはAzureOpenAIVectorizerを設定します。これで、検索するときにクエリを自動でベクトル化できるようになります。

```python
from azure.search.documents.indexes.models import (
    SearchIndex,
    SearchField,
    SearchFieldDataType,
    VectorSearch,
    HnswAlgorithmConfiguration,
    VectorSearchProfile,
    AzureOpenAIVectorizer,
    AzureOpenAIVectorizerParameters,
)

def create_index_with_vectorizer(client, index_name: str):
    fields = [
        SearchField(name="id", type=SearchFieldDataType.String, key=True),
        SearchField(name="content", type=SearchFieldDataType.String, searchable=True),
        SearchField(name="file_name", type=SearchFieldDataType.String, filterable=True),
        SearchField(name="page", type=SearchFieldDataType.String),
        SearchField(name="url", type=SearchFieldDataType.String),
        SearchField(
            name="content_vector",
            type=SearchFieldDataType.Collection(SearchFieldDataType.Single),
            searchable=True,
            vector_search_dimensions=1536,
            vector_search_profile_name="my-vector-profile",
        ),
    ]

    vector_search = VectorSearch(
        algorithms=[HnswAlgorithmConfiguration(name="my-hnsw")],
        profiles=[
            VectorSearchProfile(
                name="my-vector-profile",
                algorithm_configuration_name="my-hnsw",
                vectorizer_name="my-vectorizer",
            )
        ],
        vectorizers=[
            AzureOpenAIVectorizer(
                vectorizer_name="my-vectorizer",
                parameters=AzureOpenAIVectorizerParameters(
                    resource_url="[AOAI_ENDPOINT]",
                    deployment_name="text-embedding-3-small",
                    model_name="text-embedding-3-small",
                    api_key="[AOAI_API_KEY]",
                ),
            )
        ],
    )

    index = SearchIndex(name=index_name, fields=fields, vector_search=vector_search)
    client.create_or_update_index(index)
    print(f"Created: {index_name}")
```

### Step 3: レイヤー別にドキュメントを登録

ドキュメントはカテゴリ（要件定義、仕様、詳細設計、基礎知識）ごとに別のインデックスに分けて登録します。こうしておくと、検索したときにカテゴリ別のコンテキストを整理した形でLLMに渡せます。

```python
LAYER_TO_FOLDER = {
    "requirements": "_requirements_definition_",
    "specifications": "_specification_",
    "detailed_design": "_detailed_design_",
    "explanation": "_basic_knowledge_",
}

for layer, folder in LAYER_TO_FOLDER.items():
    index_name = f"{prefix}{folder}{date_suffix}"
    create_index_with_vectorizer(client, index_name)
    
    # レイヤーに属するチャンクを抽出して登録
    chunks = [c for c in all_chunks if c["layer"] == layer]
    search_client = client.get_search_client(index_name)
    search_client.upload_documents(chunks)
```

## 検索側の実装: ハイブリッド検索

インデックスにベクトルフィールドを用意したら、キーワード検索とベクトル検索を同時に投げられるようになります。

```python
from azure.search.documents.models import VectorizedQuery

def search_with_hybrid(index_name: str, query: str, top: int = 5):
    vector_query = VectorizedQuery(
        vector=generate_embeddings(query),
        k_nearest_neighbors=top,
        fields="content_vector",
    )
    search_client = client.get_search_client(index_name)
    results = search_client.search(
        search_text=query,           # キーワード検索
        vector_queries=[vector_query], # ベクトル検索
        select=["content", "file_name", "page", "url"],
        top=top,
    )
    return results
```

> **ポイント**
>
> <strong>`VectorizedQuery`</strong><strong> と </strong><strong>`VectorizableTextQuery`</strong><strong> は役割が違います。</strong>上のコードは `VectorizedQuery` なので、<strong>クエリのベクトル化を自分でやっています</strong>（`generate_embeddings(query)` のところ）。なので、この形だけなら実はインデックス側の Vectorizer は使われてないんですよね。
>
> 設定した Vectorizer をちゃんと活かして<strong>ベクトル化を Azure 側に任せる</strong>なら、`VectorizableTextQuery(text=query, k_nearest_neighbors=top, fields="content_vector")` みたいに<strong>文字列のまま渡します</strong>。こっちならアプリ側に embedding を呼ぶコードもキーもいらなくなります。

## Tips

> **Tips**
>
> インデックス名に日付のサフィックス（YYYYMMDD）を付けておくと、正規表現で最新版を自動で拾えて地味に便利です

> **Tips**
>
> ベクトルフィールドや Vectorizer を後から足すのは結構面倒です（既存ドキュメントを取り込み直すことになるので、結局作り直した方が早い）。<strong>最初から入れておく</strong>のが無難です

> **Tips**
>
> 削除→再作成するときは、他のインデックスを巻き込まないように、消す対象はちゃんとリストで書き出しておきましょう

## 参考リンク

- [Azure AI Search ベクトル検索の概要](<https://learn.microsoft.com/azure/search/vector-search-overview>)
- [統合ベクトル化（Vectorizer）](<https://learn.microsoft.com/azure/search/vector-search-integrated-vectorization>)
- [azure-search-documents Python SDK](<https://pypi.org/project/azure-search-documents/>)
- [RAGのtop-k設定とトークン上限のトレードオフ（別記事）](<https://kt-tech.blog/blogs/rag-topk-token-tradeoff>)

## まとめ

- Vectorizerなしのインデックスではハイブリッド検索が正しく機能しないため、Vectorizer付きで再作成が必要
- AzureOpenAIVectorizerを使うことで、検索時のクエリベクトル化をAzure側に任せられる
- ドキュメントをレイヤー別のインデックスに分けると、RAGに渡すコンテキストの構造がわかりやすくなる
