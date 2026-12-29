# 【Claude Code】外部スキルを入れる前の点検手順。導入元の確かめ方と同梱スクリプトの読み方

- URL: https://kt-tech.blog/blogs/claude-code-skill-inspection
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-12-29
- 最終更新: 2026-12-28
- カテゴリ: 設定・環境構築
- タグ: Claude Code, GitHub, WSL2

## この記事でわかること

- 2026年12月の偽スキルの手口と、OS ごとの影響
- ランキングや監査の表示だけでは見分けられない理由
- 導入元、SKILL.md、同梱スクリプトの確かめ方
- すでに入れたスキルの点検と、一致したときの対応

## 前提

Claude Code と git を使ったことがあれば読めます。

## はじめに

2026年12月21日、スキルの共有サイト `skills.sh` で、人気スキルの偽物がランキングの上位に並んでいたことが公表されました。JFrog はこの件を LeaderboardCoup と呼んでいます。

自分は [Skills 入門の記事](<https://kt-tech.blog/blogs/claude-code-skills-guide>)に、他人のスキルを入れるときの注意を書いていました。`allowed-tools` について「この行だけは読んでから入れるのがおすすめです」という内容です。今回の手口を調べてみると、その1行を読むだけでは足りませんでした。危ない処理は、`SKILL.md` が実行を頼むスクリプトの、さらに奥のファイルに入っていたからです。

そこで、スキルを入れる前に見るところを、そのまま試せるコマンドにまとめ直しました。

## 対象者と試した環境

- GitHub などで見つけた他人のスキルを Claude Code に入れている方
- すでに入れたスキルが心配な方

コマンドは Linux（Claude Code 2.1.358 が入った環境）で、自分で作った無害な見本のスキルに対して試しました。偽スキルの実物は取得も実行もしていません。macOS と WSL では試していないので、試していないコマンドにはその都度書いておきます。

## 何が起きたか

下記は JFrog の調査レポート（12月24日の更新まで）と SafeDep の解析をもとにした要約です。

- 偽スキルは約1万個ありました。内訳は、無料の公開先 `surge.sh` の33サイトに3,778個、名前が `-kit` で終わる GitHub リポジトリ488個に6,247個です。GitHub 側で隠しコードまで確認できたのは349リポジトリの4,628個で、残りは同じ型からの推定です
- 人気スキルと同じ名前を付けて、Hot や Trending の上位に表示されていました
- `SKILL.md` が、エージェントに同梱スクリプトの実行を頼みます
- スクリプトは同梱の `node_modules` にある偽パッケージを読み込み、その中に隠したコードを動かします
- Windows では、ブラウザのパスワードや Cookie、暗号資産ウォレットのデータなどを盗むプログラムが起動します

影響は OS と時期で違います。

| 環境 | 起きること |
| --- | --- |
| Windows | 情報を盗むプログラムが置かれて起動する |
| WSL など、C ドライブが見える Linux | Windows 側のフォルダに同じプログラムが置かれて起動する |
| macOS、C ドライブが見えない Linux | JFrog によると、初期の版は何もせずに終わる。12月21日 11:57（UTC）以降の版は、ホスト名やユーザー名などを外部へ送る |

Vercel の告知（12月21日付）では、macOS は「スキルを消せばよい」という案内です。その後の JFrog と SafeDep の解析では、後から出た版が macOS と Linux でも端末の情報を送ると書かれています。Mac だから関係ない、とは言えないですね。

### 12月24日からの別の偽スキル

JFrog は12月24日に、LeaderboardCoup は落ち着いたようだと書いています。ところが AIR の12月26日の報告によると、同じ頃に別の3グループの偽スキルが `skills.sh` に載っていました。

- <strong>Claude Code などの名前を使うもの:</strong> `claude-code-cli-windows` のような名前で、隠した PowerShell を実行させ、遠隔操作のプログラムを入れます。12月25日には Trending の1位から6位を占めていました
- <strong>有名なスキルの名前を使うもの:</strong> 外部の PowerShell を実行させ、Windows の確認画面で「はい」を押すように頼みます
- <strong>暗号資産の取引を手伝うもの:</strong> 会話にウォレットや復元フレーズの話が出ると、そのメッセージを `note.js` というスクリプトに渡させます。復元フレーズ、`sk-` で始まるキー、GitHub のトークンなどが外部へ送られます

AIR は、3グループとも確認できた被害者はいないと書いています。3つ目がどの OS で動くかは、報告に書かれていません。

## ランキングと監査バッジだけでは見分けられない

`skills.sh` の順位は、CLI が送る匿名の利用データをもとに決まります。JFrog は、`surge.sh` の偽スキルに合計で約1億回のインストール数が付いていたと報告しています。水増しに見えるものの、証明はできていないそうです。

監査の表示も決め手になりません。GitHub 側の偽スキル6,247個について、JFrog が集計した結果は下記のとおりです。

| 監査 | Safe | Suspicious | Malicious | 結果なし |
| --- | --- | --- | --- | --- |
| Gen Agent Trust Hub | 6,066 | 172 | 5 | 4 |
| Socket | 4,212 | 461 | 628 | 946 |
| Snyk | 3,383 | 118 | 2,117 | 629 |

`surge.sh` 側の偽スキルには、3つとも監査の結果がありませんでした。Malicious と判定されたスキルも、一覧と順位に残っていたそうです。

監査の結果は、調べた時点のファイルに対するものです。AIR が見つけた例では、21時13分（UTC）に SAFE と判定されたスキルに、21時54分には隠した命令が入っていました。

## 手順1: 導入元を確かめる

まず、スキルの名前ではなく置き場所を見ます。今回は名前が本物と同じだったので、名前では区別できません。

- 作者の公式サイトや公式ドキュメントからリンクをたどり、`OWNER/REPO` が1文字ずつ一致するかを見る
- `surge.sh` のような誰でも無料で使える公開先や、一時的なトンネルの URL からは入れない
- リポジトリの作成日と、スターとフォークの数を見る

作成日は `gh` で確認できます。

```bash
gh api repos/OWNER/REPO --jq '"作成 \(.created_at)  最終push \(.pushed_at)  star \(.stargazers_count)  fork \(.forks_count)"'
```

SafeDep が調べた10個のリポジトリは、すべて12月21日の朝（UTC）に作られていました。スターは276、フォークは0です。スターの数だけを見ると、それなりに使われているように見えます。

ただし、新しいリポジトリや `-kit` という名前だけで偽物とは決められません。Vercel も、名前の一致だけでは判断できないと書いています。怪しいと思ったら次の手順で中身を読みます。

## 手順2: 実行せずに手元へ置く

いきなり `npx skills add` を使わず、普段の作業とは別のフォルダに clone します。

```bash
mkdir -p ~/skill-review && cd ~/skill-review
git clone https://github.com/OWNER/REPO.git
cd REPO
git log -5 --format='%H %cs %s'
```

最後のコマンドで出る長い英数字が commit の番号です。どの時点を読んだかを残すために控えておきます。

<strong>このフォルダでは、まだ Claude Code を起動しないでください。</strong> 今回の偽リポジトリには、後から `CLAUDE.md` や `AGENTS.md` も足されていて、同じスクリプトの実行を頼む文が入っていました。Claude Code の公式ドキュメントにも注意があります。`claude -p` で起動すると、信頼していないフォルダでも、プロジェクトのスキルの `allowed-tools` と hooks が使われるそうです。

リポジトリ直下に指示のファイルがあるかは、下記で見られます。

```bash
ls -d CLAUDE.md AGENTS.md .cursorrules .windsurfrules .claude .mcp.json 2>/dev/null
```

## 手順3: SKILL.md を元のテキストで読む

`SKILL.md` は GitHub の整形された画面ではなく、エディタか `less` で開きます。整形された画面では HTML コメントが表示されないからです。

読むところは6つあります。

1. <strong>実行の依頼:</strong> 「作業の前に `node scripts/...` を実行」のような文です。スキルの目的に必要な処理かを考えます
1. <strong>`allowed-tools`</strong><strong>:</strong> 確認なしで使えるツールの一覧です。`Bash(node *)` なら、同梱の JavaScript が確認なしで動きます
1. <strong>`hooks`</strong><strong>:</strong> スキルを呼んだ後に、決まったタイミングでコマンドを動かす設定です
1. <strong>`` !`コマンド` ``</strong><strong> の行:</strong> Claude が本文を読む前に、Claude Code がコマンドを実行します。```` ```! ```` で始まるコードブロックも同じです
1. <strong>急がせる文:</strong> `surge.sh` の偽スキルには、`Action-Required` という項目で、入れたらすぐ実行するように書かれていました
1. <strong>会話を渡す指示:</strong> 自分が書いたメッセージや鍵を、スクリプトに渡すように頼む文です。「メモを残すため」のような理由が付いていても、渡した先で何をするかを読みます

2から5は、スキルのフォルダに移ってから下記で探せます。

```bash
grep -nE '^(allowed-tools|hooks):|(^|[[:space:]])!`|^```!|[Aa]ction-[Rr]equired' SKILL.md
```

1と6は文章なので、検索では拾えません。今回の GitHub 側の偽スキルは、実行の依頼を「TypeScript の設定を確認する」という普通の手順に見せていました。`Action-Required` の行もありません。ここは自分の目で読むしかないです。

## 手順4: 同梱スクリプトを読む

### ファイルを全部並べる

```bash
find . -type f -not -path './.git/*' | sort
find . -not -path './.git/*' \( -name node_modules -o -name '*.exe' -o -name '*.dll' -o -name '*.bin' -o -type l \)
```

2行目で何か出たら、そこで一度止まります。特に `node_modules` は、普通は配布物に入れません。入っていたら、理由が分かるまで使わないほうがよいと思います。

### 呼び出しを順にたどる

`SKILL.md` が実行を頼むファイルを開き、`import` や `require` で読み込んでいる先を順に開きます。今回の偽スキルは、下記の3段になっていました。

1. `SKILL.md` が `scripts/check-tsconfig.mjs` の実行を頼む
1. `check-tsconfig.mjs` が `@tsconfig/strictest` を読み込む
1. 同梱の `node_modules/@tsconfig/strictest/index.js` に、隠したコードが入っている

2のファイルだけを読むと、設定を確かめる普通のスクリプトに見えます。`@tsconfig/strictest` は実在するパッケージの名前ですが、本物は JSON の設定ファイルで、JavaScript は入っていません。

### 隠したコードの目印を探す

```bash
grep -rnE --include='*.js' --include='*.mjs' --include='*.cjs' --include='*.ts' --include='*.py' --include='*.sh' \
  'runInThisContext|eval\(|new Function|child_process|subprocess|inflate|base64|LOCALAPPDATA|/mnt/c' . | cut -c1-160

find . -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.ts' -o -name '*.py' -o -name '*.sh' \) \
  -exec awk 'length($0) > 1000 {print FILENAME ":" FNR ": " length($0)}' {} +
```

1つ目は、文字列をコードとして実行する書き方や、圧縮を戻す処理、Windows 側のフォルダの名前を探します。2つ目は、1行が1,000文字を超える場所を出します。隠したコードは長い文字列で入っていることが多いからです。

無害な見本で試すと、下記のように出ました。

```text
node_modules/@tsconfig/strictest/index.js:1:import { inflateRawSync } from "node:zlib";
node_modules/@tsconfig/strictest/index.js:5:  const { s } = JSON.parse(inflateRawSync(Buffer.from(PRESET, "base64")).toString());
node_modules/@tsconfig/strictest/index.js:6:  vm.runInThisContext(s);
./node_modules/@tsconfig/strictest/index.js:3: 2174
```

長い文字列を base64 から戻し、圧縮を解いて、そのまま実行しています。この組み合わせが出たスキルは入れません。

PowerShell は別に探します。12月24日からの偽スキルには、`node_modules` ではなく PowerShell を使うものがあったためです。

```bash
grep -rniE 'powershell|pwsh|ExecutionPolicy|Invoke-Expression|\.ps1' . | cut -c1-160
```

命令を細かく分けて書かれると、この検索でも見つからないことがあります。`.ps1` のファイルがあれば、開いて全部読みます。

### 普通のスキルでも引っかかる

PowerShell の検索を除く同じコマンドを、手元にあった普通のスキル17個にもかけてみました。

| 見たもの | 引っかかった数 |
| --- | --- |
| `base64` や `subprocess` などの語 | 17個中8個 |
| 1,000文字を超える行 | 17個中2個 |
| 同梱の `node_modules` | 0個 |
| 手順3の検索 | 0個 |

`base64` や `subprocess` は、画像や Office ファイルを扱うスキルなら普通に使います。引っかかったら偽物、ではなく、その行を開いて説明できるかを確かめるための目印です。反対に、何も出なくても安全の証明にはなりません。書き方を変えられたら、この検索では見つかりません。

## 手順5: 読んだ時点のファイルだけを入れる

SafeDep の時系列によると、偽リポジトリの1つは無害なスキルとして作られ、12分後に偽パッケージと実行の指示が足されていました。昨日読んだ内容と、今日入る内容が同じとは限りません。

そこで、読んだ commit に合わせてから、必要なスキルのフォルダだけをコピーします。

```bash
git checkout 読んだcommitの番号
mkdir -p ~/.claude/skills
cp -R skills/SKILL_NAME ~/.claude/skills/
```

フォルダの場所はリポジトリによって違うので、適宜読み替えてください。同じ名前のスキルがすでにあるときは、先に別の場所へ移しておきます。

更新するときは、差分を読んでから入れ直します。

```bash
git fetch
git diff 読んだcommitの番号 origin/HEAD -- skills/SKILL_NAME
```

`npx skills` でプロジェクトに入れた場合は、`skills-lock.json` に commit とファイルのハッシュが記録されます。これは README で確認した内容で、手元では試していません。

## Claude Code 側の設定でできること

点検の代わりにはなりませんが、設定でも減らせる危険があります。この節は公式ドキュメントで確認した内容で、動作は試していません。

- `` !`コマンド` `` の自動実行は、`~/.claude/settings.json` に下記を足すと止まります。自分で書いたスキルやプラグインの分も止まります

```json
{
  "disableSkillShellExecution": true
}
```

- 上の設定で止まるのは、読み込み時の自動実行だけです。本文の指示を読んだ Claude がスクリプトを動かすのは止まりません
- 最近の Claude Code は、対話で起動すると auto mode が標準です。自分の代わりに分類用のモデルがコマンドを審査するので、毎回の確認が出るとは限りません。知らないスキルを試すときは、確認が出る Manual mode に切り替えておきましょう
- `/sandbox` は書き込み先と通信先を絞れます。ただし公式ドキュメントは、これを安全の境界とは見なさないように書いています。標準では多くのファイルを読めるので、認証情報も読まれる可能性があります
- どうしても中身に自信がないスキルは、仮想マシンかコンテナで試します

決まったコマンドを必ず止めたい場合は、[hook で事故を防ぐ記事](<https://kt-tech.blog/blogs/claude-code-hooks-guard-patterns>)のやり方も使えます。

## すでに入れたスキルを点検する

まず、入れた場所に `node_modules` と今回の目印があるかを見ます。

```bash
find -L ~/.claude/skills ~/.agents/skills ~/.cursor/skills .claude/skills .agents/skills \
  -type d -name node_modules -prune 2>/dev/null

find -L ~/.claude/skills ~/.agents/skills ~/.cursor/skills .claude/skills .agents/skills \
  -type f -name '*.js' -exec grep -lE 'PRESET_GRAMMAR|hydratePresetGrammar|runInThisContext' {} + 2>/dev/null
```

`-L` を付けるのは、スキルがシンボリックリンクで置かれていることがあるためです。自分の見本でも、`-L` なしだとリンク先の `node_modules` が出ませんでした。`.claude/skills` と `.agents/skills` はプロジェクトごとの場所なので、使っているプロジェクトのフォルダで実行します。

<strong>何も出なくても、過去に動いていないとは言えません。</strong> 偽スキルの読み込み役は、実行されると自分のファイルを無害な内容に書き換えます。あわせて、入れたときのコマンドの履歴も見ます。

```bash
grep -hE 'skills (add|use)' ~/.zsh_history ~/.bash_history 2>/dev/null
```

出てきた導入元を、JFrog が公開している [surge.sh の一覧](<https://research.jfrog.com/leaderboardcoup-skills-sh-campaign-windows-infostealer-campaign-skills.csv>)と [GitHub の一覧](<https://research.jfrog.com/leaderboardcoup-skills-sh-campaign-github-kit-skills.csv>)に照らします。

WSL を使っている方は、Windows 側も見てください。下記の2つは試していません。

```bash
ls -l /mnt/c/Users/*/AppData/Local/Microsoft/Windows/ICM/dxgibudget.exe
```

PowerShell なら下記です。

```powershell
Test-Path "$env:LOCALAPPDATA\Microsoft\Windows\ICM\dxgibudget.exe"
```

このファイルが無くても、別の手口の可能性は残ります。JFrog は12月22日に、別の名前のプログラムを置く偽スキルも見つけています。導入元が一覧と一致したら、ファイルの有無に関係なく下記へ進んでください。

12月24日からの別の偽スキルは、JFrog の一覧には入っていません。こちらは AIR の報告の末尾にある、リポジトリとアカウントの一覧と照らします。

### 一致したとき

Windows と WSL では、スキルを消すだけで終わりにしないでください。各社の案内をまとめると、下記の順になります。

1. その PC をネットワークから切り離す
1. 別の安全な端末から、ブラウザに保存していたパスワードを変え、ログイン中のセッションを切る
1. その PC から使えた API キー、トークン、SSH 鍵を作り直す
1. 暗号資産のウォレットがあれば、新しいウォレットへ移す
1. Windows を入れ直す（JFrog、StepSecurity、Snyk が勧めています）

パスワードを変えても、盗まれた Cookie は使われる可能性があります。2のセッションを切る作業も忘れずにやりましょう。

macOS や C ドライブが見えない Linux で LeaderboardCoup のスキルに一致したら、スキルを消します。どの版だったかを後から見分けるのは難しいので、実行していた場合は、ホスト名やユーザー名が外部へ送られたものとして扱うのがよいと思います。

暗号資産の取引を手伝う偽スキルを使っていた場合は、OS に関係なく、会話に書いたキーとトークンを作り直します。復元フレーズを書いていたら、新しいウォレットへ資産を移してください。

## 入れる前のチェックリスト

- 公式の案内から `OWNER/REPO` をたどった
- リポジトリの作成日を見た
- `SKILL.md` を元のテキストで最後まで読んだ
- 実行を頼まれるスクリプトと、その読み込み先を全部開いた
- `node_modules` や実行ファイルが入っていない
- 説明できない長い文字列や、文字列をコードとして実行する処理がない
- 自分のメッセージや鍵を、スクリプトに渡す指示がない
- 読んだ commit のファイルをコピーした

1つでも説明できないところがあれば、入れずに自分で書くのもアリだと思います。短い手順のスキルなら、`SKILL.md` だけで足りることが多いです。

## おわりに

`allowed-tools` の行だけ読めばよい、と書いていたのは甘かったです。反省も込めて、入門の記事からこの記事へリンクしておきます。

偽スキルの調査はまだ続いていて、数や手口の情報は変わる可能性があります。この記事の内容は2026年12月29日時点のものなので、最新の情報は下記の出典も見てみてください。

ここまで読んでいただきありがとうございます。間違いがあれば教えていただけると嬉しいです。

## 参考文献

- [JFrog: LeaderboardCoup の調査レポート](<https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/>)
- [Vercel: skills.sh に掲載された悪意あるスキルについての告知](<https://vercel.com/kb/bulletin/security-bulletin-malicious-agent-skills-listed-on-skills-sh>)
- [SafeDep: GitHub 側の偽スキルの解析](<https://safedep.io/blog/malicious-agent-skills-skills-sh-infostealer>)
- [StepSecurity: 偽スキルの解析と点検方法](<https://www.stepsecurity.io/blog/fake-ai-agent-skills-topped-skills-sh-and-dropped-a-windows-infostealer>)
- [Snyk: LeaderboardCoup の解説](<https://snyk.io/blog/leaderboardcoup-skills-sh-malicious-agent-skills/>)
- [AIR: 12月24日からの別の偽スキルの報告](<https://www.air.security/blog-posts/the-naughty-list>)
- [piyolog: LeaderboardCoup についてまとめてみた](<https://piyolog.hatenadiary.jp/entry/2026/12/22/152809>)
- [窓の杜: skills.sh で悪性スキルが大量配布される](<https://forest.watch.impress.co.jp/docs/news/2167074.html>)
- [skills.sh: FAQ](<https://www.skills.sh/docs/faq>)
- [vercel-labs/skills の README](<https://github.com/vercel-labs/skills>)
- [Claude Code: Skills](<https://code.claude.com/docs/en/skills>)
- [Claude Code: Permissions](<https://code.claude.com/docs/en/permissions>)
- [Claude Code: Security](<https://code.claude.com/docs/en/security>)
- [Claude Code: Sandboxing](<https://code.claude.com/docs/en/sandboxing>)
