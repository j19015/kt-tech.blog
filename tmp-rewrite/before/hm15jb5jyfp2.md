# 【JS】便利なconsoleメソッドについて

- URL: https://kt-tech.blog/blogs/hm15jb5jyfp2
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-04-01
- 最終更新: 2026-12-06
- カテゴリ: 勉強会

## この記事でわかること

- console.log 以外の 8 つの console メソッドと、それぞれの実行結果
- 配列やオブジェクトを表で見る console.table、処理時間を測る console.time の使いどころ
- %c と CSS でログを装飾する書き方

## 前提

JavaScript を書いたことがあり、console.log でログを出した経験があれば十分です。ブラウザの開発者ツールが開ければその場で試せます。

## 概要

こちらの記事は勉強会にて発表を行うための資料になっております。

自分は、`console.log("~~~~~")`しか基本的に使うことがないので、初めての情報に目から鱗状態でした！

Qiitaで拝見させていただいた下記の記事をもとに、自分なりの解釈を加えて作成しています。

参考: [console.log だけじゃない！便利な console メソッド（Qiita）](<https://qiita.com/S4nTo/items/453b5e6ee933765211ec>)

## console.log()

個人的にはこれをよく使います（というかこの形式しか知らなかった.....）

```javascript
console.log("ログを出力しています。");
console.log(10000);
console.log(true);
```

## console.log() を CSS で装飾する

第一引数の中に `%c` を置いて、第二引数に CSS を渡してあげると、`%c` 以降の出力を装飾できるみたいです。

```javascript
console.log("%ckt-tech.blog","background-color: blue; color: white; padding: 20px;");
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdvgd000003b6qpq05o315.png)

個人的には、エンタメ系のWebサービスなどの検証ツールに仕込んで、エンドユーザにより楽しんでもらうのに使えたらいいんじゃないかと思いました。

## console.table()

console.table()は表形式のデータ(配列やオブジェクト)をコンソール上において表で出力を行ってくれます。

```javascript
console.table({
    'Date': new Date().getFullYear(),
    'platform': 'Qiita',
    'post1': 'blog1',
});
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdvrt300013b6q9gqp2jg5.png)

データが大量にある時に、Excelにまとめて見たいな〜と思う時があるので、そういう時に一旦`console.table`に頼ってみるのもありかもと思いました。

## console.group()

`console.group`を使用するとメッセージをグループ化して、インデントして表示することができます。まとめたいものを `console.group`() と console.groupEnd() で囲めばOKです。

```javascript
console.group("処理1");
console.log("処理1の内容です。");
console.log({"message":"成功です。"});
console.groupEnd()

console.group("処理2");
console.log("処理2の内容です。");
console.log({"message":"成功です。"});
console.groupEnd()
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdw1ny00023b6qzabpb9o4.png)

並列実行してる関数ごとにまとめて出力できたりしたら便利だな〜と思いました。最近並列実行を意識して開発しているので、ぜひ使いたい！

## console.dir()

console.dir()を使用するとオブジェクトのプロパティを一覧形式でコンソールに表示することができます。オブジェクトの構造や中身を探索するときに役立てられます。

```javascript
const user = {
  name: "kt",
  age: 23,
  address: {
    city: "Shizuoka",
    country: "Japan"
  }
};
console.dir(user);
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdwggq00033b6q68q7s3yo.png)

個人的には`console.log()`の使い勝手とあまり変わらないので、今のところ使いどころは思いつかないです。DOMツリーとかの表示に使うという記事をいくつか見たので、今後やってみて便利さを実感してみたいと思います。

## console.time()

console.time()を使用すると処理にかかる時間を計測することができます。使い方は簡単で、console.time()とconsole.timeEnd()で計測したい箇所を挟んであげれば計測できます。

```javascript
console.time("test1");
let i = 1;
while (i < 10000) {
  i++;
}
console.timeEnd("test1");
```

> **注意**
>
> `console.time()` と `console.timeEnd()` に渡す<strong>ラベルは揃えておく必要があります</strong>。違う名前を渡すと「Timer 'xxx' does not exist」と警告が出て、計測結果が出ません。ちなみにラベルを省略すると `default` という名前になります。

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdwovg00043b6qxfmhy454.png)

実行時間を見たい時とか結構あるので、これはとてもありがたい。

## console.count()

呼び出された回数を記録するメソッドで、呼び出されるたびに回数を出力してくれます。

```javascript
function exampleFunction() {
  console.count('Function call count');
}
for (let i = 0; i < 5; i++) {
  exampleFunction();
}
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdwvam00053b6qojv0gy1q.png)

内部的には変数を作ってそこに毎回インクリメントしているんだと思いますが、繰り返しの数を別で使いたい時もあるので、個人的には変数を作って毎回インクリメントする方法の方が好きかも....という気持ちです。

## console.error()

エラーメッセージを出力できます。コンソール上では赤色で表示されます。

```javascript
console.error("これはerrorです。");
```

![](https://pub-9d03846db4364486bb0806774184931a.r2.dev/images/clugdx01p00063b6qmsugbgi0.png)

最近よく使っています。エラーログがわかりやすくなるので、デバッグがしやすくなる印象です。

## console.warn()

console.warn()はコンソールに警告メッセージを出力するのに使います。潜在的な問題や、注意が必要な状況を知らせるときに使うみたいです。コンソール上では黄色で表示されます。

これはあまり使っていませんでしたが、エラーとの対比で今後使ってみたいと思います。

```javascript
console.warn("これは警告です。");
```

## さいごに

よく使う`console`メソッドでしたが、知らないオプションが多々あったので今後活用していきたいと思いました。

最後まで、ご覧いただきありがとうございます。

> **Tips**
>
> ちなみに、ここで紹介したメソッドは<strong>本番ビルドには残さない</strong>のが基本です。`console.table` や `console.time` はデバッグ中はかなり便利なんですが、消し忘れるとユーザーのコンソールにそのまま出ちゃいます。ESLint の `no-console` を入れておくと、リントの段階で気づけるのでおすすめです。

## 参考リンク

- [console.log だけじゃない！便利な console メソッド（Qiita）](<https://qiita.com/S4nTo/items/453b5e6ee933765211ec>)
- [MDN: console](<https://developer.mozilla.org/ja/docs/Web/API/console>)
