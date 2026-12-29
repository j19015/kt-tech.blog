# 【AWS】Lambdaを用いて、Route53にAレコードを登録する

- URL: https://kt-tech.blog/blogs/d7cmt1cxo34b
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2023-10-06
- 最終更新: 2026-12-06
- カテゴリ: 実装
- タグ: AWS

## この記事でわかること

- Lambda から Route 53 に A レコードを登録する実装コード（AWS SDK v3）
- 必要な IAM 権限と、本番ではどこまで絞れるか
- API Gateway 経由だと event.body が文字列になって踏む落とし穴
- 入力を検証せずにレコード名にする危うさ

## 前提

Route 53 でドメイン（ホストゾーン）を取得済みであること。AWS コンソールに入れて、Lambda 関数と IAM ロールを作成できる権限があれば十分です。

## 概要

今回は、「<strong>Lambda を用いて、Route 53 に A レコードを登録する</strong>」というテーマで記事を書いてみました。

> **ポイント**
>
> 下記の例のように、取得してあるドメインに IP アドレスを元にした A レコードを動的に登録していきます。用途としては <strong>IP アドレスを固定にできないとき</strong>などです。
>
> （例）`127-0-0-1.example.com` / `127-0-0-2.example.com`

## 導入手順

### Lambda を作成する

あまり経験がない方は [Lambda の入門（公式ドキュメント）](<https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/getting-started.html>) を参照いただけると良いと思います。

> **注意**
>
> 下のコードは `require` を使った CommonJS 形式なので、ファイル名を `index.mjs` から <strong>`index.js`</strong><strong> に変更</strong>しておいてください（コンソールの既定は `index.mjs` = ESM です）。`.mjs` のままでいきたいなら、`require` を `import { Route53Client, ChangeResourceRecordSetsCommand } from "@aws-sdk/client-route-53";` に、`exports.handler` を `export const handler` に書き換えればOKです。

### Role について

Lambda にアタッチする `Role` には `AmazonRoute53FullAccess` のポリシーを付与しておいてください。付与されていないと <strong>A レコードを作成する権限</strong>がなく、エラーになります。

> **Tips**
>
> `AmazonRoute53FullAccess` は<strong>全ホストゾーンを好きにいじれる権限</strong>なので、手元で試す分には楽なんですが、本番では対象のホストゾーンに絞ったインラインポリシーにしておくのがいいと思います。必要なのは `route53:ChangeResourceRecordSets` だけで、Resource を `arn:aws:route53:::hostedzone/対象ID` に絞れます。

### Lambda の処理

```javascript
const { Route53Client, ChangeResourceRecordSetsCommand } = require("@aws-sdk/client-route-53"); 

exports.handler = async function (event, context) {
    // Route53への接続
    const route53 = new Route53Client();

    // 変更を行うドメイン名とhostedzone IDを入力
    const hostedZoneId = '********';
    const recordName = 'example.com';
    
    // IPアドレスを取得
    const newIpAddress = event.body.address;

    //レコード名を作成('.'->'\u2019へ正規化した上で結合)
    const newRecordName=newIpAddress.replace(/\./g, '-')+'.'+recordName

    // Aレコードの変更リクエストを作成
    const changeBatch = {
        Changes: [
            {
                Action: 'UPSERT',
                ResourceRecordSet: {
                    Name: newRecordName,
                    Type: 'A',
                    TTL: 300,
                    ResourceRecords: [
                        { Value: newIpAddress }
                    ]
                }
            }
        ]
    };
    
    // レコードの変更を実行
    try {
        const command = new ChangeResourceRecordSetsCommand({
            HostedZoneId: hostedZoneId,
            ChangeBatch: changeBatch
        });

        const response = await route53.send(command);

        console.log(response);
        
        return {
            statusCode: 200,
            body: JSON.stringify(response)
        };
    } catch (error) {
        console.error(error);
        
        return {
            statusCode: 500,
            body: JSON.stringify(error.message)
        };
    }
};
```

### test を実行する

今回は、送られてきた IP アドレスの `.` を `-` に変換した文字列をドメインの頭につける形で、<strong>A レコード</strong>を登録します。下記の JSON でテストを行います。

```json
{
  "body": {
    "address": "127.0.0.1"
  }
}
```

> **注意**
>
> <strong>このコードはテストイベント前提です。</strong>コンソールのテストでは `event.body` がオブジェクトのまま届くので `event.body.address` で取れるんですが、<strong>API Gateway 経由で呼ぶと </strong><strong>`event.body`</strong><strong> は文字列</strong>になっていて、`undefined` になっちゃいます。実際に使うときは `const { address } = JSON.parse(event.body)` みたいにパースしてあげてください。

> **重要**
>
> <strong>入力をそのままレコード名にするのはやめてください。</strong>上のコードは受け取った文字列をチェックせずに DNS レコード名にしちゃっています。外部から叩けるエンドポイントにするなら、<strong>IP アドレスの形式かどうかを先にチェック</strong>しておいてください（例: `/^\d{1,3}(\.\d{1,3}){3}$/` で弾く）。そうしないと、意図しないサブドメインを好き放題作られてしまいます。

### 実行結果の確認

Route 53 で自分が選択したホストゾーン（`example.com`）に <strong>A レコード</strong>が登録されていたら OK です。

## 参考リンク

- [Lambda の入門（公式ドキュメント）](<https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/getting-started.html>)
- [ChangeResourceRecordSetsCommand（AWS SDK for JavaScript v3）](<https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/route-53/command/ChangeResourceRecordSetsCommand/>)

## おわりに

今回の記事では、<strong>Lambda で Route 53 に A レコードを登録</strong>してみたい時に、Lambda にどんな処理を書けばいいのか記述をしました。

今回の内容を応用すれば、<strong>IPアドレスの変更等を検知した場合</strong>や、<strong>EC2の起動を検知した場合</strong>などに、<strong>Aレコードを新しく登録</strong>もしくは<strong>更新する</strong>などもできると思います。
