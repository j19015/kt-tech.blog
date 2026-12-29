# 【セキュリティ】技術記事における機密情報マスキング設計パターン

- URL: https://kt-tech.blog/blogs/security-masking-design-pattern
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-01-19
- 最終更新: 2026-12-06
- カテゴリ: 設計

## この記事でわかること

- 公開前にマスクすべき情報の 7 カテゴリと、それぞれの Before / After
- 変数名や関数名に混ざる固有名詞が一番見落としやすいということ
- マスク後も技術的な意味が残るプレースホルダーの揃え方
- 公開前に回す 4 つのチェック

## 前提

特にありません。業務で得た知見を公開する立場の人なら、言語やツールを問わず使えます。

> **ポイント**
>
> 技術ブログやドキュメントを公開するときに、機密情報をちゃんと隠すためのルールの作り方をまとめました。

## はじめに

開発中に学んだことを技術記事として出したい。でも、コードやログをそのまま載せると会社名やAPIキーが漏れてしまう...みたいなことありますよね。

Claude Code Skills で記事を自動で書く仕組みを作ったときに、機密情報をマスキングするルールを決めたので、他でも使えるように整理してみました。

---

## マスキングが必要な理由

技術記事を公開するときは、下記のリスクがあります。

1. セキュリティリスク: APIキーやパスワードの漏洩
1. プライバシーリスク: 個人情報の流出
1. ビジネスリスク: 競合への情報漏洩
1. コンプライアンスリスク: 契約違反・NDA違反

かといって、隠しすぎると今度は記事として何も伝わらなくなるので、そのへんのバランスが大事かなと思います。

## マスキング対象の7つのカテゴリ

### 1. 会社・組織情報

会社名、プロジェクト名、リポジトリ名、チーム名とかが対象です。

```markdown
# Before
〇〇社の××プロジェクトで...
△△/△△リポジトリの...

# After
[Company]の[ProjectName]で...
[organization]/[repository]の...
```

> **注意**
>
> 例外: React, Next.js, Django みたいに公開されている OSS の名前は隠さなくて大丈夫です

### 2. 認証・シークレット情報

APIキー、アクセストークン、パスワード、データベースの接続文字列とかが対象です。

```bash
# Before
Authorization: Bearer sk-1234567890abcdef
DATABASE_URL=postgres://user:pass@host:5432/db

# After
Authorization: Bearer [API_KEY]
DATABASE_URL=postgres://[user]:[password]@[host]:5432/[database]
```

> **重要**
>
> 隠すのは値だけで、変数名（OPENAI_API_KEY など）は残してOKです

### 3. ファイルパス

ホームディレクトリやプロジェクト固有のパスが対象です。

```bash
# Before
/Users/tanaka/Desktop/Job/Company/project/src/components/

# After
./src/components/
# または
[project-root]/src/components/
```

### 4. 個人情報

氏名、メールアドレス、電話番号、社内の Slack/GitHub ID とかが対象です。

```markdown
# Before
田中太郎さんに確認して...
tanaka@company.com

# After
[Name]に確認して...
[email@example.com]
```

### 5. URL・エンドポイント

社内システムの URL、ステージング環境、管理画面の URL とかが対象です。

```bash
# Before
https://admin.company-internal.com/dashboard
https://api.staging.project-name.jp/v1/users

# After
https://[internal-admin-url]/dashboard
https://[staging-api]/v1/users
```

### 6. コード内の固有名詞

ビジネスロジック固有の変数名や、社内用語が入った関数名が対象です。

```typescript
// Before
const acmeUserId = "usr_12345";
async function processFooBarOrder(orderId: string) {

// After
const userId = "[USER_ID]";
async function processOrder(orderId: string) {
```

> **重要**
>
> <strong>このカテゴリが一番見落としやすいです。</strong>環境変数や URL は隠すものとして意識しやすいんですが、変数名や関数名に混ざった固有名詞はコードの一部に見えるので、普通に読み飛ばしちゃうんですよね。grep するときは文章だけじゃなく、コードブロックの中の識別子まで見てください。

### 7. インフラ・ネットワーク情報

内部の IP アドレス、サーバー名、ポート番号とかが対象です。

```bash
# Before
192.168.1.100:8080
db-server-prod-01.internal

# After
[internal-ip]:8080
[db-server].internal
```

---

## マスキングの判断基準

迷ったときは、下記のチェックリストで判断します。

- <input type="checkbox" disabled> この情報が外部に出ると問題になるか？
- <input type="checkbox" disabled> 競合他社に知られて困る情報か？
- <input type="checkbox" disabled> 個人を特定できる情報か？
- <input type="checkbox" disabled> セキュリティリスクになりうるか？

> **注意**
>
> 原則: 1つでも当てはまったらマスクする。迷ったらとりあえずマスク。

## マスキングプレースホルダー一覧

| 種類 | プレースホルダー | 例 |
| --- | --- | --- |
| 会社名 | [Company] | [Company]のプロジェクト |
| プロジェクト名 | [ProjectName] | [ProjectName]リポジトリ |
| APIキー | [API_KEY] | Bearer [API_KEY] |
| パスワード | [PASSWORD] | password=[PASSWORD] |
| ファイルパス | [project-root] | [project-root]/src/ |
| 個人名 | [Name] | [Name]さんに確認 |
| メール | [email@example.com] | 連絡先: [email@example.com] |
| 内部URL | [internal-url] | https://[internal-url]/api |

## マスク後の品質チェック

マスクしたあとは、下記を確認します。

1. Grep チェック: 会社名・プロジェクト名が残っていないか
1. パスチェック: 絶対パスが残っていないか
1. シークレットチェック: キー・トークンらしき文字列がないか
1. 可読性チェック: マスク後も技術的に意味が通るか

## 自動化への組み込み

このマスキングのルールは、Claude Code Skills の自動記事化に組み込んでおくと、手でチェックする手間が減らせます。

```markdown
# ~/.claude/skills/[skill-name]/MASKING_RULES.md
# にルールを定義して、SKILL.md に
# 「記事を書く前に MASKING_RULES.md を読む」と書いておく
# （自動で読まれるのは SKILL.md だけなので、参照を書かないと読まれないことがある）
```

---

## まとめ

- マスクする対象は7カテゴリ（組織・認証・パス・個人・URL・コード・インフラ）
- プレースホルダーを揃えておくと、マスクしたあとも読みやすい
- 「迷ったらマスク」が原則
- 公開されている OSS の名前や公式ドキュメントの URL は隠さなくていい
- 自動記事化の Skill に組み込んでおくと、手でチェックする手間を減らせる

## 参考リンク

- [GitHub: Secret scanning](<https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning>)
- [OWASP: Information exposure](<https://owasp.org/www-community/Improper_Error_Handling>)
- [Claude Code × Notion で開発セッションを自動記事化する仕組み（別記事）](<https://kt-tech.blog/blogs/claude-code-notion-auto-article>)
