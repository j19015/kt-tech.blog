# 【設定・環境構築】Claude Code をプロジェクトごとに別アカウント/サブスクで使い分ける — CLAUDE_CONFIG_DIR × zsh 自動切替

- URL: https://kt-tech.blog/blogs/claude-code-per-project-account-config-dir
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-06-25
- 最終更新: 2026-12-28
- カテゴリ: 設定・環境構築
- タグ: Claude Code, zsh, macOS, Terminal

## この記事でわかること

- Claude Code のログイン状態はアカウント単位ではなく、設定ディレクトリ単位だということ
- CLAUDE_CONFIG_DIR で設定ごと分けて、別サブスクにログインする手順
- zsh の chpwd フックで、ディレクトリを移動するだけで切り替える設定
- プロジェクト内の .claude/ は影響を受けないので、チーム共有設定はそのまま使えること

## 前提

Claude Code CLI と zsh。切り替え先の Claude アカウント（サブスクリプション）がもう一つあること。macOS 想定ですが Linux でも考え方は同じです。

> Claude Code の認証って、実は「アカウント単位」じゃなくて「設定ディレクトリ単位」なんですよね。これを使えば、特定のプロジェクトでだけ別の Claude サブスクリプション/アカウントを使い分けられます。`CLAUDE_CONFIG_DIR` と zsh の `chpwd` フックを組み合わせて、ディレクトリを移動するだけで勝手に切り替わるようにしたので、そのやり方を書いておきます。

## はじめに

Claude Code を色々な用途で使っていると、「このプロジェクトだけは別の Claude アカウント（別のサブスクリプション）で動かしたい」みたいな場面が割と出てきます。個人用と業務用でプランを分けているとか、請求を分けたいとか、そういうケースです。

Claude Code のログイン状態ってマシン全体で共有されているように見えるんですが、実は<strong>設定ディレクトリ単位</strong>で持っています。なのでこの記事では、その仕組みを使って「特定のディレクトリの下にいるときだけ、別アカウントに勝手に切り替わる」環境を作っていきます。

> **ポイント**
>
> <strong>2026年12月の追記</strong>
> 2026年12月時点だと、公式ドキュメントの [Authentication](<https://code.claude.com/docs/en/authentication>) にも、複数アカウントを使い分ける方法としてこのやり方が載ってます。あと v2.1.239 からは、プロジェクトの `settings.json` の `env` で `CLAUDE_CONFIG_DIR` を指定できなくなりました。この記事みたいにシェル側で設定するやり方は今も普通に使えます。ついでに、Tips の `settings.local.json` の説明が間違ってたので直しました(すみません...)

## 1. 認証は「設定ディレクトリ単位」

Claude Code の設定は、デフォルトだと `~/.claude` の下に置かれます。ログイン情報の保存場所は OS で違って、macOS だと基本はキーチェーン、Linux だと `~/.claude/.credentials.json` です。どちらも設定ディレクトリに紐づいているので、普段の設定のまま `/login` で切り替えるとマシン全体に影響しちゃいます。

そこで使えるのが `CLAUDE_CONFIG_DIR` という環境変数です。これを指定すると、Claude Code は設定ディレクトリごと差し替えて起動してくれます。別のディレクトリを指定すれば、そっちに独立した設定とログイン状態を持てるという感じです。

なので、「アカウントごとに設定ディレクトリを分ける」のが基本の考え方になります。

- デフォルト: `~/.claude`（アカウントA）
- 切替用: `~/.alt-claude`（アカウントB）

## 2. 切替用ディレクトリで別アカウントにログイン

まずは切り替え先のアカウント用に設定ディレクトリを作って、そこで `/login` します。`CLAUDE_CONFIG_DIR` を付けて起動するのを忘れないようにしてください。

```bash
CLAUDE_CONFIG_DIR="$HOME/.alt-claude" claude
# 起動後、/login で別アカウントを認証 → /exit
```

初回はフォルダの信頼確認（"Do you trust this folder?"）がもう一回出てきます。新しい設定ディレクトリには信頼した記録がないからなので、自分の作業フォルダならそのまま信頼しちゃって大丈夫です。ログインが終われば、アカウントB のログイン情報がアカウントA とは別に保存されます。macOS だとキーチェーンの中に `~/.alt-claude` 用の項目が別にできるので、`~/.alt-claude` に `.credentials.json` が見当たらなくても大丈夫です。Linux だと `~/.alt-claude/.credentials.json` に保存されます。

## 3. ディレクトリ移動で自動切替（zsh chpwd）

正直、毎回環境変数を付けて起動するのはめんどくさいので、「特定のディレクトリの下に入ったら勝手に `CLAUDE_CONFIG_DIR` が入って、出たら外れる」仕組みを zsh の `chpwd` フックで作ります。`~/.zshrc` に下記を足してください（`work/project-a` のところは2か所とも、ご自身の対象プロジェクトのパスに置き換えてください）。

```bash
# 特定プロジェクト配下でだけ別アカウント設定を使う
_claude_config_switch() {
  case "$PWD" in
    "$HOME/work/project-a"|"$HOME/work/project-a/"*)
      export CLAUDE_CONFIG_DIR="$HOME/.alt-claude" ;;
    *)
      unset CLAUDE_CONFIG_DIR ;;
  esac
}
autoload -U add-zsh-hook
add-zsh-hook chpwd _claude_config_switch
_claude_config_switch   # シェル起動時にも即適用
```

`add-zsh-hook chpwd` で、ディレクトリを移動するたびにこの関数が走ります。最後の行は、シェルを起動した時点のカレントディレクトリでも判定させるためのものです。パスを2つ並べているのは、`project-abc` みたいに同じ文字で始まる別のフォルダまで切り替わらないようにするためです。

## 4. 動作確認

対象のディレクトリとそれ以外で、ちゃんと環境変数が切り替わるか確かめてみます。

```bash
cd ~/work/project-a && echo "$CLAUDE_CONFIG_DIR"
# → /Users/you/.alt-claude が出ればOK

cd ~ && echo "[${CLAUDE_CONFIG_DIR}]"
# → [] (空) ならデフォルトに戻っている
```

対象の下では切り替え用のディレクトリ、それ以外では空（＝デフォルトの `~/.claude`）になっていれば成功です！あとは対象プロジェクトで `claude` を起動するだけで、勝手にアカウントB で動いてくれます。地味に便利です。どのアカウントで動いているかは、起動したあとに `/status` で確認できます。

## 5. エイリアス方式（自動切替が不要なら）

ディレクトリで勝手に切り替わるのが好みじゃなければ、エイリアスでも同じことができます。

```bash
alias alt-claude='CLAUDE_CONFIG_DIR="$HOME/.alt-claude" claude'
```

`alt-claude` と打ったときだけ別アカウントで起動します。シンプルなんですが、起動するコマンドを自分で使い分けないといけないので、まぁ好みかなと思います。

## Tips

- `CLAUDE_CONFIG_DIR` で差し替わるのはグローバルの設定と認証（`~/.claude` にあたるもの）だけで、プロジェクト内の `.claude/`（共有の settings / hooks / skills など）は今までどおりリポジトリから読まれます。なのでチームの harness 設定はそのまま効きます。
- プロジェクトの `.claude/settings.local.json` もリポジトリ側にあるので、切り替えても変わりません。逆に新しい設定ディレクトリ側で空っぽから始まるのは、`~/.claude/settings.json` のユーザー設定、ユーザー用の `CLAUDE.md`・skills・agents、plugins、ユーザー単位の MCP サーバー設定、セッション履歴です。必要なら作り直してください。
- 自動で切り替わるのは「新しく起動する `claude` プロセス」だけです。もう起動しているセッションのアカウントが途中で変わることはないです(変わったら逆に怖い)
- API キー方式（`ANTHROPIC_API_KEY` をエイリアスで切り替える）でも分けられますが、そっちは従量課金の API 利用になるので注意です。サブスクリプションを使い分けたいなら、この記事の `CLAUDE_CONFIG_DIR` のやり方がいいと思います。
- 環境変数に `ANTHROPIC_API_KEY` が入っていると、サブスクリプションのログインより API キーが優先されます。普通に起動したときは、使うかどうかを最初に1回聞かれて、許可すると API キーに切り替わります。`claude -p` だと聞かれずに使われます。サブスクリプションで動かしたいときは `unset ANTHROPIC_API_KEY` してから起動してください。

## トラブルシューティング

- <strong>切り替わらない</strong>: まず `echo $CLAUDE_CONFIG_DIR` で今の値を見てみてください。`source ~/.zshrc` で読み込み直したか、対象パスの綴りが合っているかも確認しておくといいです。
- <strong>再ログインしたい</strong>: 切り替え先で `CLAUDE_CONFIG_DIR="$HOME/.alt-claude" claude` を起動して、`/login` し直せばOKです。ログインはディレクトリごとに別々です。
- <strong>フォルダ信頼を毎回聞かれる</strong>: 信頼した記録は設定ディレクトリごとに別で持っているからです。聞かれるのは新しいディレクトリで初めて使うときだけです。

## まとめ

- Claude Code の認証は「アカウント単位」じゃなくて「設定ディレクトリ単位」です
- `CLAUDE_CONFIG_DIR` で設定とログインを丸ごと分けられます
- zsh の `chpwd` フックを使えば、特定のプロジェクトの下に入ったときだけ勝手にアカウントが切り替わります
- プロジェクト内の `.claude/` は影響を受けないので、チームで共有している harness はそのまま使えます

複数のアカウントやサブスクリプションを使い分けたい人には、`CLAUDE_CONFIG_DIR` がいちばん素直で安全なやり方かなと思います。同じように困っている方の参考になれば嬉しいです！

## 参考リンク

- [Claude Code: Settings](<https://code.claude.com/docs/en/settings>)
- [Claude Code Harness 入門 — チームで共有する .claude/ の3層構成（別記事）](<https://kt-tech.blog/blogs/claude-code-harness-team-layout>)
- [tmux + Ghostty + Claude Code で作るターミナル開発環境（別記事）](<https://kt-tech.blog/blogs/tmux-ghostty-claude-code-setup>)
