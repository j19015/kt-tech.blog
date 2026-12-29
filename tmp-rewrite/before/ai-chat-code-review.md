# 【学習メモ】AIチャットアプリのコードレビュー観点と改善プロセス

- URL: https://kt-tech.blog/blogs/ai-chat-code-review
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2026-02-02
- 最終更新: 2026-12-06
- カテゴリ: 学習メモ

## この記事でわかること

- 20 ファイル超の大きな PR を、4 つの観点に分けて別々にレビューするやり方
- 指摘に信頼度スコアを付けて 80% 以上だけ採用することで、「念のため」の指摘を落とす方法
- 実際のスコアリング結果（9 件中 6 件採用）と、採用しなかったもの
- 修正の優先順（セキュリティ → データ整合性 → UX → コード品質）

## 前提

チームでのコードレビューをしたことがあれば十分です。例は React / Next.js の PR です。

> **メモ**
>
> PR全体を複数の観点から並列でレビューして、信頼度スコアで優先度をつけて直した流れをまとめました。

## はじめに

チャット履歴を永続化する機能のPR（20ファイル以上の変更）をレビューしたときの流れを振り返ります。大きなPRをなるべく楽にレビューして、本当に大事な問題だけを拾うためのやり方です。

## レビューの観点（4つの並列レビュー）

1. バグスキャン — ロジックエラー、Race Condition、型安全性
1. Git履歴レビュー — コミット間の整合性、振る舞いを変えた意図の確認
1. 既存PRコメント確認 — 過去のレビュー指摘が反映されているか
1. コメントガイダンス準拠 — コード内コメントの指示が守られているか

> **Tips**
>
> 4 つを<strong>別々に走らせる</strong>のがポイントです。一つのレビューで全部見ようとすると、最初に見つけた問題に引っ張られて残りが雑になりがちなんですよね。観点を固定してそれぞれ独立に回すと、見落としが減ります。

## 信頼度スコアリング

それぞれのレビューで見つかった問題に0〜100の信頼度スコアをつけて、80%以上のものだけをPRコメントに投稿しました。こうすると「念のため」くらいのふわっとした指摘を落とせるので、本当に直すべき問題に集中できます。

### 実際のスコアリング結果

| Issue | 信頼度 | 採用 |
| --- | --- | --- |
| Typo: `xxx_promt` → `xxx_prompt` | 95% | ✅ |
| Race Condition: セッションID上書き | 90% | ✅ |
| isSessionLoading 未使用 | 90% | ✅ |
| Path Traversal リスク | 85% | ✅ |
| useQuery enabled未設定 | 85% | ✅ |
| キャラ未発見サイレント失敗 | 85% | ✅ |
| Timezone問題 | 70% | ❌ |
| トランザクション未使用 | 70% | ❌ |
| Hydrationミスマッチ | 65% | ❌ |

## 修正の優先順位

採用した6件は、下記の優先度で直しました。

1. セキュリティ（Path Traversal）— path.basename()で正規化
1. データ整合性（Race Condition）— sessionIdをローカル変数にコピー
1. UX（isSessionLoading）— 入力フォームをdisabled制御
1. 堅牢性（キャラ未発見フォールバック、enabled）
1. コード品質（Typo修正）

## 追加のリファクタリング

レビュー指摘を直したあと、ついでにベストプラクティスの観点でもう少し手を入れました。

- useEffect + useState → useQuery に置換（TanStack Query導入）
- zustand storeからサーバーデータ（characters配列）を削除し、queryのdataを直接使用
- let排除（Map lookup、nullish coalescingで代替）
- 重複コード削減（appendMessageヘルパー、content.trim()の一元化）
- `catch (error: any)` → `instanceof APIError` の型安全なエラーハンドリング

このうち useQuery への置き換えは、別記事の [TanStack QueryでuseEffect/useStateパターンを撲滅する](<https://kt-tech.blog/blogs/tanstack-query-replace-useeffect>) で詳しく書いています。

## 参考リンク

- [コードレビューで見つけたセキュリティ・並行処理の落とし穴と修正アプローチ（別記事）](<https://kt-tech.blog/blogs/code-review-security-concurrency>)
- [Next.js + Prismaでチャット履歴を永続化する設計と実装（別記事）](<https://kt-tech.blog/blogs/nextjs-prisma-chat-history>)

## まとめ

- 大きなPRは、観点を分けて並列でレビューすると漏れが減る
- 信頼度スコア（80%以上だけ採用）で、ノイズっぽい指摘を落とせる
- 直す順番はセキュリティ → データ整合性 → UX → コード品質
- レビュー指摘を直したあとに、ベストプラクティス目線でリファクタリングもしておくと割と品質が上がる
