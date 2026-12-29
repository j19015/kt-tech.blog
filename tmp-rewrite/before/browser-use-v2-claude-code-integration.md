# 【実装】browser-use v2 CLIをClaude Codeに統合してブラウザ自動操作を実現する

- URL: https://kt-tech.blog/blogs/browser-use-v2-claude-code-integration
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-03-22
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: Claude Code, 自動化

## この記事でわかること

- browser-use を Claude Code に統合する3つの方式と、CLI を選んだ理由
- 「サイトを確認して」の一言で全ページを巡回させる実際の手順
- ダークモード切替や検索フォームなど、操作を伴うテストの書き方

## 前提

Claude Code インストール済み / Python 3.11 以上 / uv。なおこの記事のコマンド例は browser-use CLI v2 時点のものです（CLI 3.0 での変更点は本文冒頭の注記を参照）

> **ポイント**
>
> browser-use v2 CLIをClaude Codeのスキルとして入れて、「サイトを確認して」の一言でWebサイトの全ページを自動で巡回させる方法をまとめました。セットアップから実際の動作確認まで、コマンド付きで書いていきます。

> **注意**
>
> <strong>この記事は v2 時点の内容です。</strong>2026年1月の <strong>CLI 3.0</strong> で、操作モデルそのものが変わりました。
>
> - <strong>固定のアクション群（</strong><strong>`open`</strong><strong> / </strong><strong>`state`</strong><strong> / </strong><strong>`click <index>`</strong><strong>）から、エージェントが Python を直接書いて実行する方式へ</strong>（Browser Harness）
> - スキル登録はこの記事の `curl` ではなく <strong>`browser-use skill install`</strong> コマンドで行います（Claude Code / Codex / Cursor / Gemini などに対応）
>
> 下記のコマンド例は v2 のものとして読んでください。ただ、<strong>「デプロイ後の全ページをエージェントに巡回させる」という使い方自体は v3 でもそのまま使えます</strong>（むしろ Python を書ける分、柔軟になってます）。

## はじめに

AIエージェントにブラウザ操作を任せたい場面、結構増えてきたなと思います。デプロイ後の動作確認とか、フォーム入力のテスト、スクリーンショットを撮るとか、手でやっていた作業をClaude Codeに丸投げできたらかなり楽ですよね。

browser-use v2は「Make websites accessible for AI agents」をコンセプトにした、AIエージェントがWebサイトを自動で操作できるオープンソースのツールです。CLI、MCPサーバー、Claude Codeスキルなど、組み込み方も色々用意されています。

この記事では、CLI方式でClaude Codeに組み込んで、実際にブログサイトの全ページの動作確認を自動でやらせた例を紹介します。

---

## browser-use v2 の統合方式

browser-useをClaude Codeで使う方法は下記の3つです。

| 方式 | 費用 | 特徴 |
| --- | --- | --- |
| Cloud MCPサーバー | 有料（API Key必要） | セットアップが簡単、クラウドでブラウザ実行 |
| ローカルMCPサーバー | 無料（LLM API費用のみ） | ローカルでブラウザ実行、MCP経由で操作 |
| CLIスキル | 無料（LLM API費用のみ） | 最も軽量、bashコマンドで直接操作 |

CLI方式が一番軽くて、追加のAPIキーも要らないので、今回はこれでいきます。

---

## セットアップ手順

### 1. browser-use CLIのインストール

uvのグローバルツールとして入れます。

```bash
uv tool install 'browser-use[cli]'
```

これで `browser-use`、`bu`、`browser`、`browseruse` の4つのエイリアスが使えるようになります(4つもいるのかは謎)。

### 2. Chromiumのインストール

browser-useが使うヘッドレスChromiumをインストールします。

```bash
browser-use install
```

Playwright経由でChromiumがダウンロードされます（約160MB）。

### 3. インストールの確認

```bash
browser-use doctor
```

下記のように出ればOKです。

```text
Diagnostics:
  ✓ package: browser-use
  ✓ browser: Browser profile available
  ○ api_key: No API key configured     # CLIローカル利用には不要
  ○ cloudflared: Not available          # トンネル機能未使用なら不要
  ✓ network: Network connectivity OK
```

`api_key` と `cloudflared` は CLIをローカルで使うだけなら要らないので、警告が出ていても気にしなくて大丈夫です。

### 4. Claude Codeスキルとして登録

browser-use公式が提供するスキルファイルをダウンロードします。

```bash
mkdir -p ~/.claude/skills/browser-use
curl -sL -o ~/.claude/skills/browser-use/SKILL.md \
  https://raw.githubusercontent.com/browser-use/browser-use/main/skills/browser-use/SKILL.md
```

これだけで完了です。意外と簡単。Claude Codeに「ブラウザで確認して」「サイトを開いて」みたいに頼むと、勝手にこのスキルを使ってくれます。

---

## CLIの基本コマンド

### ワークフロー

browser-use CLIの基本的な操作の流れは下記の通りです。

```mermaid
flowchart TD
    A[browser-use open URL] --> B[browser-use state]
    B --> C{操作対象を特定}
    C --> D[browser-use click index]
    C --> E[browser-use input index text]
    C --> F[browser-use scroll down]
    D --> G[browser-use screenshot]
    E --> G
    F --> B
    G --> H{完了?}
    H -->|No| B
    H -->|Yes| I[browser-use close]
```

### 主要コマンド一覧

| コマンド | 説明 |
| --- | --- |
| `browser-use open <url>` | ページを開く |
| `browser-use state` | 操作可能な要素をインデックス付きで表示 |
| `browser-use click <index>` | 要素をクリック |
| `browser-use input <index> "text"` | 要素にテキスト入力 |
| `browser-use screenshot [path]` | スクリーンショットを取得 |
| `browser-use scroll down/up` | スクロール |
| `browser-use eval "js code"` | JavaScript実行 |
| `browser-use get text <index>` | 要素のテキストを取得 |
| `browser-use wait text "text"` | テキストが表示されるまで待機 |
| `browser-use close` | セッション終了 |

### ブラウザモード

```bash
browser-use open <url>                    # ヘッドレス（デフォルト）
browser-use --headed open <url>           # ウィンドウ表示（デバッグ用）
browser-use --profile "Default" open <url> # Chrome実ブラウザ（ログイン済み状態）
browser-use --connect open <url>          # 既存Chromeに接続
```

`--headed` をつけるとブラウザのウィンドウが出るので、動作確認のときに便利です。`--profile` を使えばChromeの既存のプロファイル（ログイン済みのCookieなど）をそのまま使えます。

---

## 実践：ブログサイト全ページ自動巡回テスト

実際にブログサイトの全ページを自動で巡回して動作確認した例です。「全てのページを見に行って動作確認して」と頼んだだけで、Claude Codeが自分で下記をやってくれました。

### 確認対象

- トップページ（スクロールで全体確認）
- ブログ一覧（ページネーション）
- 記事詳細ページ（本文レンダリング含む）
- カテゴリページ
- タグページ
- アーカイブページ
- 検索ページ（実際の検索実行含む）
- Aboutページ
- ダークモード切替

### トップページの確認

ページを開いてスクリーンショットを撮り、スクロールして全体を確認します。

```bash
browser-use open https://example.com && browser-use screenshot /tmp/home.png
browser-use scroll down --amount 800 && browser-use screenshot /tmp/home2.png
```

### 要素の動的な取得と操作

`state` コマンドで操作できる要素をインデックス付きで取ってきて、そのインデックスで操作する、という流れです。

```bash
browser-use state
# 出力例:
# [29]<a /> kt-tech.blog
# [30]<a /> Home
# [31]<a /> Blog
# [770]<a /> トラブルシューティング  18記事
```

インデックスを使って操作します。

```bash
browser-use click 770
```

### JavaScriptでURLを一括取得

`eval` コマンドでJavaScriptを直接実行できるので、ページ内のリンクをまとめて集めるのも楽です。

```bash
browser-use eval "Array.from(document.querySelectorAll('a')).filter(a => a.href.includes('/tags/')).map(a => a.href).slice(0, 5)"
# 出力: ['https://example.com/tags/react', 'https://example.com/tags/typescript', ...]
```

### ダークモード切替テスト

テーマ切替ボタンもインデックスで操作できます。

```bash
# テーマ切替ボタンを探す
browser-use state | grep "Toggle theme"
# [2878]<button id=radix-:Rsjlb: ... /> Toggle theme
```

ボタンをクリックしてメニューを開き、ダークモードを選択します。

```bash
browser-use click 2878
browser-use state | grep "Dark"
# [3409]<div role=menuitem /> Dark
browser-use click 3409
browser-use screenshot /tmp/dark.png
```

### 検索機能のテスト

フォームの入力と送信も自動でできます。

```bash
browser-use open https://example.com/searches
browser-use input 4 "Next.js"
browser-use keys "Enter"
browser-use wait selector "article" --timeout 10000
browser-use screenshot /tmp/search_result.png
```

### セッション管理

複数のセッションを使い分けて、並行で作業させることもできます。

```bash
browser-use open https://example.com                            # メインセッション
browser-use --session search open https://example.com/searches  # 別セッション
browser-use sessions                                            # セッション一覧
browser-use close --all                                         # 全セッション終了
```

---

## 今回の巡回テスト結果

全ページを巡回した結果、全部ちゃんと動いていることを確認できました。

| ページ | ステータス |
| --- | --- |
| トップページ | OK |
| ブログ一覧（ページネーション） | OK |
| 記事詳細 | OK |
| カテゴリページ | OK |
| タグページ | OK |
| アーカイブページ | OK |
| 検索ページ（検索実行含む） | OK |
| Aboutページ | OK |
| ダークモード切替 | OK |

「動作確認して」の1回の指示で、約10ページの巡回、スクリーンショット、フォーム入力のテスト、ダークモード切替の確認まで全部自動でやってくれました。これはかなり嬉しい。

---

## Tips: browser-use CLIを使いこなすコツ

### 1. 必ず state を先に実行する

要素のインデックスは毎回変わるので、操作する前に必ず `state` で最新のインデックスを取り直しましょう。

### 2. --headed でデバッグ

ヘッドレスで思った通りに動かないときは、`--headed` をつけてブラウザのウィンドウを出して、目で見て確認するのが早いです。

### 3. eval で複雑な操作を効率化

DOMをまとめて取りたいときやページ内のURLを集めたいときは、`eval` でJavaScriptを直接実行しちゃうのが楽です。

### 4. コマンドチェーンを活用

依存関係のないコマンドは `&&` でつなげると速いです。

```bash
browser-use open https://example.com && browser-use screenshot /tmp/page.png
```

### 5. Cookie管理でログイン状態を保持

ログインが必要なサイトは `--profile` か Cookie管理コマンドを使います。

```bash
browser-use --profile "Default" open https://github.com  # ログイン済みプロファイルを使用
browser-use cookies export cookies.json                   # Cookie保存
browser-use cookies import cookies.json                   # Cookie復元
```

---

## トラブルシューティング

| 症状 | 対処法 |
| --- | --- |
| ブラウザが起動しない | `browser-use close` → 再試行 |
| 要素が見つからない | `browser-use scroll down` → `state` で再確認 |
| Playwright MCPと競合 | Chromeが起動中だとPlaywright MCPが起動失敗する。セッション終了後に使う |
| 診断したい | `browser-use doctor` で環境チェック |

---

## 参考リンク

- [browser-use（GitHub）](<https://github.com/browser-use/browser-use>)
- [browser-use ドキュメント](<https://docs.browser-use.com/>)
- [CLI 3.0 のリリースノート（操作モデルの変更点）](<https://browser-use.com/changelog/1-7-2026>)
- [Claude Code: Skills](<https://code.claude.com/docs/en/skills>)
- [ブラウザ自動操作でファイルを集めるときの落とし穴集（別記事）](<https://kt-tech.blog/blogs/browser-automation-download-pitfalls>)

---

## まとめ

- browser-use v2 CLIは無料でClaude Codeに組み込めて、ブラウザの自動操作ができる
- セットアップは `uv tool install` → `browser-use install` → スキルファイル配置の3ステップ
- `state` でインデックス取得 → `click` / `input` で操作、の基本の流れさえ覚えれば色々なテストができる
- デプロイ後の全ページ巡回、ダークモード確認、検索テストなどの手作業がかなり楽になる
- 「動作確認して」の一言でClaude Codeが自律的にサイト全体を巡回してくれる
