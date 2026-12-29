# 【トラブルシューティング】Claude Code の "Browser extension is not connected" を最後まで追う — ネイティブメッセージングと Unix ソケットで真因を確定させる

- URL: https://kt-tech.blog/blogs/claude-code-browser-extension-not-connected
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-07-30
- 最終更新: 2026-12-06
- カテゴリ: トラブルシューティング
- タグ: Claude Code, Chrome, MCP, Debugging, macOS

## この記事でわかること

- 拡張 → デスクトップアプリのネイティブホスト → Unix ソケット → Claude Code という実際の通信経路
- Browser extension is not connected を 2 コマンドで切り分ける手順（ログに Accepted があるか / ソケットが在るか）
- Unix ソケットに python3 数行で自分で接続し、サーバ側の正常性を推測から事実に変える方法
- 真因は「Claude Code はセッション起動時にしかブラウザ連携を確立しない」こと。Chrome 再起動や Reconnect が効かない理由

## 前提

macOS（パスは macOS 前提。Linux / Windows では読み替えが必要）。Claude Code CLI 2.1.x 系、Chrome 拡張「Claude in Chrome」1.0.8x 系。lsof / pgrep / python3 が使えること。

> <strong>概要</strong>: Claude Code のブラウザ自動操作ツールが `Browser extension is not connected` を返し続ける。公式ドキュメントに載っている手順（Chrome 再起動 / Reconnect / 再ログイン / 拡張機能の確認）を全部やっても直らなかったので、そこから `lsof` とネイティブホストのログと Unix ソケットを直接叩いて、原因がはっきりするまで追いかけた記録です。途中で一回「これは解決できないやつだ」と誤診していて、それを観測したデータでひっくり返すまでの流れもそのまま残しておきます。

## はじめに

Claude Code には、Chrome 拡張と連携してブラウザを自動操作する仕組みがあります。割と便利に使っていたんですが、ある日突然これが動かなくなりました。

```text
Browser extension is not connected. Please ensure the Claude browser extension
is installed and running, and that you are logged into claude.ai with the same
account as Claude Code. If this is your first time connecting to Chrome, you may
need to restart Chrome for the installation to take effect.
```

このエラーは公式ドキュメントの「Common error messages」にも載っている、よく出るやつです。案内されている対処はだいたい下記の 5 つです。

- Chrome と Claude Code を再起動する
- `/chrome` コマンドから Reconnect する
- `chrome://extensions` で拡張機能が有効か確認する
- `/login` でアカウント認証する
- ネイティブメッセージングホストの設定ファイルの存在を確認する

で、これを<strong>全部やりました。全部効きませんでした</strong>...泣 ここから先がこの記事の本題です。先に結論だけ言っておくと、原因は「Claude Code はセッションを起動したときにしかブラウザ連携を張らない」という挙動でした。ここに辿り着くまでに一回誤診しているので、その間違いも含めて書いていきます。

---

## 1. まず構成を確認する（ここまでは誰でもやる）

最初にやったのは、公式が案内している「設定ファイルはちゃんとあるか」の確認です。macOS だと、ネイティブメッセージングホストの定義は下記に置かれます。

```bash
ls -la ~/Library/Application\ Support/Google/Chrome/NativeMessagingHosts/
```

出てきたのは Anthropic 系のファイル 2 つでした。

| ファイル | path が指す先 | 誰のホストか |
| --- | --- | --- |
| com.anthropic.claude_code_browser_extension.json | ~/.claude/chrome/chrome-native-host | Claude Code |
| com.anthropic.claude_browser_extension.json | `/Applications/Claude.app/Contents/Helpers/chrome-native-host` | Claude デスクトップアプリ |

中身も一応見ておきます。Claude Code 側はこんな感じでした。

```json
{
  "name": "com.anthropic.claude_code_browser_extension",
  "description": "Claude Code Browser Extension Native Host",
  "path": "/Users/[user]/.claude/chrome/chrome-native-host",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://fcoeoabgfenejglbffodgkkbkcdhcgfn/"
  ]
}
```

`allowed_origins` の拡張機能 ID が、実際に入っている「Claude in Chrome」の ID と合っているかを見ます。ついでに実体がちゃんと実行できるかも確認します。

```bash
# ホストの実体が存在して実行可能か
test -x ~/.claude/chrome/chrome-native-host && echo "OK"

# 拡張機能がどのプロファイルに入っているか
ls -d ~/Library/Application\ Support/Google/Chrome/*/Extensions/fcoeoabgfenejglbffodgkkbkcdhcgfn
```

あと、ホストの実体はラッパースクリプトになっていて、中で CLI のバージョン付きバイナリを叩いていました。ここが古いバージョンを指していると「ホストが起動できない」というよくある壊れ方になるので、今のバージョンと突き合わせておきます。

```bash
cat ~/.claude/chrome/chrome-native-host
# → exec "~/.local/share/claude/versions/2.1.220" --chrome-native-host

ls ~/.local/share/claude/versions/   # 2.1.220 が実在するか
claude --version                     # 2.1.220 と一致するか
```

結果は<strong>全部正常</strong>でした。拡張機能は 1 つだけで有効、設定ファイルの origin も一致、ホストの実体も実行できてバージョンも一致。う〜ん謎。ここで一回手が止まりました。

## 2. 誤診 — 「別のホストを掴んでいるから解決不能」で打ち切ってしまった

次に、実際に動いているプロセスを見てみました。

```bash
pgrep -l -f "chrome-native-host"
# → 61450 /Applications/Claude.app/Contents/Helpers/chrome-native-host \
#          chrome-extension://fcoeoabgfenejglbffodgkkbkcdhcgfn/
```

動いていたのは<strong>デスクトップアプリ側のホストだけ</strong>で、Claude Code 側のホスト（`~/.claude/chrome/chrome-native-host`）は一度も起動していませんでした。しかもデスクトップアプリ本体は起動していないのに、そのヘルパープロセスだけが生きているという状態です。

ここで自分は、こう結論づけてしまいました。

> 拡張機能がデスクトップアプリ側のホストしか呼び出さず、Claude Code 用のホストを一度も要求していない。これは拡張機能と CLI の組み合わせの問題なので、こちらでは解決できない。

<strong>この結論は誤りでした。</strong> 孤立したヘルパーを kill しても、Chrome を完全に再起動しても状況が変わらなかったので、それが「解決不能」の裏付けっぽく見えちゃったんですよね。実際には、後述するとおり<strong>デスクトップアプリ側のホストが動いているのは正常な状態</strong>でした。

今思うと、観測できていたのは「Claude Code 側のホストが起動していない」という事実だけで、「だから繋がらない」はただの推測でした。プロセス一覧だけ見て「あるべきものが無い」と決めつけたのが間違いの原因です。

## 3. 通信経路を特定する — プロセスが開いている口を全部見る

諦めるのは一旦やめて、動いているホストプロセスが<strong>何と繋がっているのか</strong>を見ることにしました。`lsof` でプロセスが開いているファイルとソケットを列挙します。

```bash
PID=$(pgrep -f "chrome-native-host" | head -1)
lsof -p "$PID" | grep -Ei "sock|unix|TCP|claude"
```

結果的に、これが転換点でした。

```text
chrome-na 61450 [user]  9w   REG   ~/Library/Logs/Claude/chrome-native-host.log
chrome-na 61450 [user]  10u  unix  /tmp/claude-mcp-browser-bridge-[user]/61450.sock
```

ここで大事な情報が 2 つ出てきました。

- <strong>ログファイルが存在する</strong>: `~/Library/Logs/Claude/chrome-native-host.log`
- <strong>Unix ソケットを作っている</strong>: `/tmp/claude-mcp-browser-bridge-$USER/<PID>.sock`

ソケットの名前に `mcp-browser-bridge` と入ってますよね。なのでこのホストは、Chrome と喋るだけじゃなくて <strong>MCP クライアント（= Claude Code）を待ち受けるサーバでもある</strong>っぽいです。

## 4. 実際のアーキテクチャ

ログとソケットから逆算すると、経路は下記のようになっていました。

```text
+-------------------+
| Chrome 拡張        |
| (Claude in Chrome)|
+---------+---------+
          | ネイティブメッセージング (stdio)
          v
+--------------------------------------------------+
| /Applications/Claude.app/.../chrome-native-host  |
|  - Chrome とは stdio で会話                       |
|  - Unix ソケットを作って MCP クライアントを待つ        |
+---------+----------------------------------------+
          | /tmp/claude-mcp-browser-bridge-$USER/<PID>.sock
          v
+-------------------+
| Claude Code (MCP) |
+-------------------+
```

要は <strong>デスクトップアプリ側のホストが動いているのは正常</strong>で、Claude Code はそのホストが作ったソケットに繋ぎにいく側です。「Claude Code 用のホストが起動していない」のは全然異常じゃなかったんですね。第 2 節の誤診は、ここを取り違えていました。

ログの中身を見ても、この理解で合っていそうです。

```text
[INFO chrome-native-host] Chrome native host starting (version 0.1.0)
[INFO chrome-native-host] Creating socket listener: /tmp/claude-mcp-browser-bridge-[user]/61450.sock
[INFO chrome-native-host] Socket created successfully at: ...
[INFO chrome-native-host] Entering main message loop
[INFO chrome-native-host] Socket server listening for connections
```

ホストは普通に起動して、ソケットを作って待ち受けに入っています。

## 5. ログの「無いこと」が決定的な証拠になる

ここで見るべきは、ログに<strong>何が書かれているか</strong>ではなく<strong>何が書かれていないか</strong>です。Chrome を何回も再起動しているので、ログには起動・終了が何回も残っているんですが、その間ずっと下記の行が<strong>一度も出ていません</strong>でした。

```text
[INFO chrome-native-host] Accepted new MCP connection (client 1). Total clients: 1
```

これが意味するのは 1 つだけで、<strong>Claude Code は接続を試してすらいない</strong>ということです。繋ぎにいって失敗しているんじゃなくて、そもそもソケットを叩いていないんですよね。

「接続に失敗している」と「接続を試していない」は、原因が全然別物です。前者ならソケットの権限・パス・プロトコルを疑いますが、後者ならクライアント側の状態を疑うことになります。この 1 行があるかないかで、調べる範囲が半分に絞れます。

## 6. ソケットに自分で接続して切り分けを確定させる

とはいえ、「ソケット側が壊れていて、Claude Code が事前チェックで諦めている」可能性はまだ残ってます。これを潰すために、<strong>自分でソケットに繋いでみます</strong>。

```python
import socket

path = '/tmp/claude-mcp-browser-bridge-[user]/61450.sock'
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.settimeout(3)
try:
    s.connect(path)
    print('接続成功: ソケットは生きている')
    s.close()
except Exception as e:
    print('接続失敗:', type(e).__name__, e)
```

結果は接続成功。しかも、この接続がログにちゃんと残りました。お、繋がる。

```text
[INFO chrome-native-host] Accepted new MCP connection (client 1). Total clients: 1
[INFO chrome-native-host] MCP client 1 connected
[INFO chrome-native-host] MCP client 1 disconnected
```

これで確定です。<strong>ソケットは生きていて、接続を受け付けて、ログにも記録する。サーバ側は完全に正常</strong>。なので問題は Claude Code 側にしかありません。ここまで来ると、推測の入る余地はほぼ無いです。

## 7. 時系列を突き合わせて真因に到達する

最後に、Claude Code 側が「なんで繋ぎにいかないのか」を考えます。手がかりは時刻です。セッションの開始時刻、ソケットの生成時刻、認証した時刻を並べてみます。

```bash
# セッション用ディレクトリの作成時刻（= セッション開始時刻の目安）
stat -f "%SB  %N" -t "%Y-%m-%d %H:%M:%S" <session_dir>

# 現在のソケットの生成時刻
stat -f "%SB  %N" -t "%Y-%m-%d %H:%M:%S" /tmp/claude-mcp-browser-bridge-$USER/*.sock
```

並べてみた結果がこちらです。

| 時刻 | 出来事 |
| --- | --- |
| 02:02:42 | ホストがソケットを作成（当時の PID のもの） |
| 02:03:15 | Claude Code のセッションが起動（33 秒後） |
| 02:03 台 | ログに Accepted new MCP connection が無い ← セッション起動時に接続していない |
| 09:55:10 | Chrome 終了 → ソケット削除 |
| 09:55:11 / 10:01:02 | Chrome 再起動 → 新しいソケットが 2 度作られる |
| 10 時台 | ここで初めて /login を実行（セッション起動の 8 時間後） |
| 10:19:32 | 手動テスト接続だけがログに記録される |

ここから読み取れることは 2 つです。

<strong>1 つ目。ソケットが存在していた時刻にセッションが起動しているのに、接続していない。</strong> なので、単に「ソケットがまだ無かった」というタイミングの問題ではないです。

<strong>2 つ目。</strong><strong>`/login`</strong><strong> はセッション起動の 8 時間後だった。</strong> Chrome 連携は `claude.ai` アカウント認証が前提です。セッションを起動した時点でそれを満たしていないと、連携は無効と判断されるみたいです。

ここまで来ると原因が言えます。<strong>Claude Code はセッション起動時にしかブラウザ連携を張らない</strong>。起動時に認証の条件を満たしていないと連携が無効のまま固定されて、そのあと Chrome を再起動しても `/chrome` から Reconnect しても戻りません。だから 8 時間ずっと繋がらなかったんですね...笑

## 8. 対処 — なぜ Chrome 再起動では直らないのか

対処は 1 つだけです。拍子抜けするくらい簡単です。

```bash
# /login 済みを確認したうえで、Claude Code 自体を再起動する
# 会話を継続したい場合は --continue
claude --continue
```

これで一瞬で繋がりました。逆に、下記の操作は<strong>全部意味がない</strong>です。理由も一緒に書いておきます。

| やりがちな操作 | なぜ効かないか |
| --- | --- |
| Chrome を完全再起動 | ソケットが作り直されるだけ。接続する側が試みないので状況は変わらない |
| 孤立ヘルパープロセスを kill | ホスト側は元から正常。殺す必要がない |
| /chrome から Reconnect | セッション内の連携状態が無効固定されているため復活しない |
| 拡張機能の再有効化 | 拡張機能側は元から正常に動いている |
| セッション中に /login | 認証は通るが、そのセッションの連携判定はやり直されない |

次に同じ症状になったら、下記の 2 コマンドだけで切り分けは終わります。

```bash
# 1. Claude Code は接続を試みているか？（Accepted new MCP connection があるか）
tail -20 ~/Library/Logs/Claude/chrome-native-host.log

# 2. ソケットは存在するか？
ls -la /tmp/claude-mcp-browser-bridge-$USER/
```

1 で `Accepted` が無くて、2 でソケットがあるなら、<strong>Claude Code を再起動すれば直ります</strong>。長々と調べなくて大丈夫です(自分はめちゃくちゃ長々と調べました)

## 9. 教訓 — 「設定は正常なのに動かない」ときのデバッグの型

今回は一回誤診しているので、そこから持ち帰れそうなことを整理しておきます。

<strong>「あるべきものが無い」を原因と決めつけない。</strong> 第 2 節で自分は「Claude Code 用のホストが起動していない」を根拠に解決不能と結論しました。でも実際にはそれが正常な状態でした。自分が思っている構成に欠けがあるとき、欠けているのは現実じゃなくて自分の理解の方かもしれないです。

<strong>プロセス一覧の次は、必ず「何と繋がっているか」を見る。</strong> `pgrep` で分かるのは「動いているか」だけです。`lsof` まで進むと、ログの場所・ソケットの場所・通信相手が一気に分かります。今回は `lsof` を 1 回叩いたのが転換点でした。

<strong>ログは「書かれていること」より「書かれていないこと」を読む。</strong> `Accepted new MCP connection` が無いという事実で、「接続失敗」と「接続を試していない」を切り分けられました。ここは推測じゃなくて観測です。

<strong>サーバ側の正常性は、自分で叩いて確定させる。</strong> ソケットに `socket.connect()` して成功してログに残るのを見れば、「サーバ側は正常」が推測から事実になります。切り分けの片側を潰すのに、数行のスクリプトで十分です。

<strong>動かない事象は、時刻を並べると原因が見える。</strong> 「起動時刻」「リソースの生成時刻」「設定を変えた時刻」を時系列の表にすると、状態が固定されるタイプのバグは割と一発で分かります。今回は「認証したのがセッション起動の 8 時間後」が決め手でした。

<strong>「解決不能」は観測で裏付けてから言う。</strong> 対処が効かないのは「解決不能」の証拠にはならないです。効かなかった対処が全部見当違いだった、という可能性は普通にあります(今回まさにそれでした)

---

## Tips

- <strong>切り分けは </strong><strong>`pgrep`</strong><strong> → </strong><strong>`lsof`</strong><strong> → ログ → 実接続テスト → 時系列照合の順</strong>に進める。前の段が終わる前に次の推測をしない
- <strong>`lsof -p <PID>`</strong><strong> は「そのプロセスの世界地図」</strong>。ログの場所も通信相手もここで一度に分かるので、公式ドキュメントに書かれていないアーキテクチャを自力で復元できる
- <strong>ログの grep は「出ているはずの行」を探す</strong>。`Accepted` / `connected` / `listening` のような接続ライフサイクルの語を狙うと、どの段で止まっているかが特定できる
- <strong>Unix ソケットは </strong><strong>`python3`</strong><strong> 数行で叩ける</strong>。サーバ側の正常性確認に専用ツールは要らない
- <strong>セッション起動時に状態が固定される系のバグは、時系列表で必ず露出する</strong>。「あとから設定を直したのに直らない」はこのパターンを疑う
- <strong>AI エージェントに調査させるときも同じ</strong>。「解決不能」と報告してきたら、その根拠が観測なのか推測なのかを問い直すと先に進むことがある

## まとめ

- Claude Code ↔ Chrome の経路は「拡張 → デスクトップアプリ側のネイティブホスト → Unix ソケット → Claude Code」。<strong>Claude Code 用のホストが起動していないのは異常ではない</strong>
- ソケットは `/tmp/claude-mcp-browser-bridge-$USER/<PID>.sock`、ログは `~/Library/Logs/Claude/chrome-native-host.log`
- ログに `Accepted new MCP connection` が無ければ、Claude Code は接続を試みてすらいない。「接続失敗」と切り分けられる
- ソケットに自分で `socket.connect()` して成功すれば、サーバ側の正常性が確定する
- 真因は「<strong>Claude Code はセッション起動時にしかブラウザ連携を確立しない</strong>」こと。起動時に `claude.ai` 認証が済んでいないと無効固定される
- 対処は `/login` 済みを確認して <strong>Claude Code を再起動</strong>（`claude --continue` で会話継続）。Chrome 再起動・プロセス kill・Reconnect はいずれも効かない
- 「あるべきものが無い」は原因ではなく、自分のアーキテクチャ理解の欠けかもしれない。<strong>「解決不能」は観測で裏付けてから言う</strong>

## 参考リンク

- [Claude Code: Chrome 統合](<https://code.claude.com/docs/en/chrome>)
- [Chrome: Native messaging](<https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging>)
- [Model Context Protocol](<https://modelcontextprotocol.io/>)

ちなみに、ブラウザ自動操作が繋がったあとに踏んだ落とし穴は下記にまとめてます。

- [Claude Code のブラウザ自動操作でファイルをダウンロードできない問題](<https://kt-tech.blog/blogs/browser-automation-download-pitfalls>)
