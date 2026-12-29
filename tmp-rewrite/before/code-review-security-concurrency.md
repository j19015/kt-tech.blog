# 【設計】コードレビューで見つけたセキュリティ・並行処理の落とし穴と修正アプローチ

- URL: https://kt-tech.blog/blogs/code-review-security-concurrency
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 設計
- タグ: React, TypeScript

## この記事でわかること

- DB に入っている値をファイルパスに使うときの Path Traversal と、path.basename() での回避
- async 処理の途中で useRef の値が入れ替わり、別セッションに書き込む Race Condition
- early return だけで済ませるとユーザーが詰む理由
- useQuery の enabled を忘れたときに起きること

## 前提

React（hooks）と TypeScript を書いたことがあること。Next.js のコードを例にしています。

> **メモ**
>
> チャットアプリのPRレビューで見つけた、割と見落としやすいセキュリティの穴と並行処理のバグ、あとその直し方をまとめました。

## 1. Path Traversal — DBの値だからって信用しない

### 問題

```typescript
// ❌ DBから取得したファイル名をそのままpath.joinに渡している
const promptFileName = character.promptFile;
const promptPath = path.join(process.cwd(), "src/prompts", promptFileName);
fs.readFileSync(promptPath, "utf-8");
// character.promptFile が "../../etc/passwd" だったら？
```

### 修正

```typescript
// ✅ path.basename() でディレクトリトラバーサルを防止
const promptFileName = path.basename(character.promptFile);
const promptPath = path.join(process.cwd(), "src/prompts", promptFileName);
```

> **重要**
>
> `path.basename()` は `"../../etc/passwd"` から `"passwd"` だけを取り出してくれます。<strong>DB の値だから安全、とは限らないんですよね。</strong>そのレコードを入れたのが管理画面とかインポート処理なら、元をたどれば外部入力です。なので<strong>ファイルパスに使う値は、出所に関係なく正規化しておく</strong>のが安全だと思います。

## 2. Race Condition — useRefの値がasync中に変わる

### 問題

```typescript
// ❌ async処理中にsessionIdRef.currentが別のセッションに上書きされる
const sendMessage = useCallback(async (content: string) => {
  if (!sessionIdRef.current) return;

  await saveMessage(sessionIdRef.current, "user", content);
  const { text } = await getChatResponse(content);  // 数秒かかる
  // ↑ この間にキャラ変更 → sessionIdRef.current が変わる
  await saveMessage(sessionIdRef.current, "assistant", text);  // 別セッションに保存！
}, []);
```

### 修正

```typescript
// ✅ 関数冒頭でローカル変数にコピー
const sendMessage = useCallback(async (content: string) => {
  const currentSessionId = sessionIdRef.current;  // ここで固定
  if (!currentSessionId) return;

  await saveMessage(currentSessionId, "user", content);
  const { text } = await getChatResponse(content);
  await saveMessage(currentSessionId, "assistant", text);  // 安全
}, []);
```

## 3. サイレント失敗 — エラーなのにUIが何も言ってくれない

### 問題

```typescript
// ❌ キャラが見つからない → early return → ユーザーには何も見えない
const character = await getCharacterBySlug(selectedSlug);
if (!character) return;  // 永遠にチャットが使えない状態に
```

### 修正

```typescript
// ✅ デフォルトキャラにフォールバック
const character =
  (await getCharacterBySlug(selectedSlug)) ??
  (await getCharacterBySlug(DEFAULT_CHARACTER_SLUG));
if (!character) return;  // 両方なければ諦める（ありえないはず）
```

> **Tips**
>
> `if (!x) return;` は書く側からすると楽なんですが、<strong>ユーザーから見ると「何も起きない」ので、壊れてるのか待てばいいのかわからないです</strong>（これは地味につらい）。フォールバックするか、せめてエラーを画面に出すか、どっちかにしておきましょう。

## 4. useQueryのenabled未設定 — 不要なリクエスト

```typescript
// ❌ session未取得時にもクエリが走る
const { data } = useQuery({
  queryKey: ["characters", session?.user?.id],
  queryFn: () => getCharacters(session?.user?.id),  // undefined で呼ばれる
});

// ✅ enabled で制御
const { data } = useQuery({
  queryKey: ["characters", session?.user?.id],
  queryFn: () => getCharacters(session?.user?.id),
  enabled: !!session?.user?.id,  // userIdがあるときだけ
});
```

## まとめ

- DBの値でも、ファイルパスに使うなら path.basename() で正規化しておく
- async関数の中でuseRefを使うなら、冒頭でローカル変数にコピーしておく
- early returnにはフォールバックを用意して、ユーザーが詰む状態を作らない
- `useQuery` の `enabled` で要らないフェッチを止める

## 参考リンク

- [OWASP: Path Traversal](<https://owasp.org/www-community/attacks/Path_Traversal>)
- [TanStack Query: Dependent Queries](<https://tanstack.com/query/latest/docs/framework/react/guides/dependent-queries>)
- [AIチャットアプリのコードレビュー観点と改善プロセス（別記事）](<https://kt-tech.blog/blogs/ai-chat-code-review>)
