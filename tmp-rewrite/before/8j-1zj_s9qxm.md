# 【Ubuntu24.04LTS】DNS永続化設定

- URL: https://kt-tech.blog/blogs/8j-1zj_s9qxm
- 著者: Koki（https://kt-tech.blog/about）
- 公開日: 2024-06-25
- 最終更新: 2026-12-06
- カテゴリ: 設定・環境構築

## この記事でわかること

- 再起動や DHCP で DNS 設定が戻ってしまう原因と、netplan で永続化する方法
- /etc/resolv.conf を systemd-resolved に管理させるシンボリックリンクの張り方
- resolvectl status で設定が実際に効いているかを確かめる方法

## 前提

Ubuntu 24.04 LTS または 26.04 LTS / sudo 権限 / netplan を使う構成（Ubuntu 18.04 以降の既定）

## 概要

この記事では Ubuntu 24.04 LTS の初期設定の際の、DNS の永続化設定の手順についてまとめています。

`/etc/resolv.conf` を直接編集しても、<strong>再起動や DHCP の再取得で元に戻ってしまう</strong>んですよね。というのも、Ubuntu 18.04 以降は netplan と systemd-resolved がネットワーク設定を管理していて、`/etc/resolv.conf` はその<strong>結果が書き出されるだけのファイル</strong>だからです。

なので、永続化したいなら上流の netplan に書く必要があります。

```mermaid
flowchart TD
    A["netplanの設定"] -->|apply| B["systemd-resolved"]
    F["DHCP"] -.->|未設定なら上書き| B
    B -->|生成| C["resolve/resolv.conf"]
    C -.->|リンク| D["/etc/resolv.conf"]
    D --> E["アプリの名前解決"]
```

編集するのは一番上の netplan の設定ファイルで、`/etc/resolv.conf` は一番下流の「出力結果」という感じです。この記事では、この流れを上から順に作っていきます。

## 環境

- OS: <strong>Ubuntu 24.04 LTS</strong>
- 仮想化: <strong>UTM</strong>
- インターフェース名: `enp0s1`（環境によって違うので `ip a` で確認）

> **ポイント**
>
> この手順は <strong>Ubuntu 26.04 LTS（Resolute Raccoon、2026年4月リリース）でも同じ</strong>みたいです。netplan と systemd-resolved の組み合わせは Ubuntu 18.04 以降の推奨の方法で、今も変わってないです。

## 手順

### systemd-resolvedのインストール

```bash
sudo apt update
sudo apt install systemd-resolved
```

### systemd-resolvedの起動

```bash
sudo systemctl start systemd-resolved
sudo systemctl enable systemd-resolved
```

### シンボリックリンクの確認

```bash
sudo ln -sf /run/systemd/resolve/resolv.conf /etc/resolv.conf
```

> **Tips**
>
> リンク先には `resolv.conf` と `stub-resolv.conf` の2つがあります。既定は後者で、`127.0.0.53` を経由して systemd-resolved が名前解決します（キャッシュや DNSSEC が効く）。今回張ってる `resolv.conf` は実際の DNS サーバーの IP が直接書かれるもので、`127.0.0.53` を理解しないコンテナやツールがある環境ではこっちが無難かなと思います。あとで出てくる `resolvectl status` の `resolv.conf mode` が `uplink` になっていれば、この状態です。

### resolvectlコマンドの使用

```bash
resolvectl status
```

### DNS設定の編集

```bash
sudo vi /etc/netplan/01-netcfg.yaml
```

> **注意**
>
> パスは `/etc/netplan/` です。(最初に書いたときは間違えてました...すみません)`~/etc/netplan/` だとホームディレクトリ配下を見にいってしまうので、新規ファイルができるだけで設定は反映されません。ファイル名ももしかしたら環境によって `00-installer-config.yaml` とかだったりするので、`ls /etc/netplan/` で実在するファイルを確認してから編集してください。

```javascript
network:
  version: 2
  ethernets:
    enp0s1:
      dhcp4: yes
      nameservers:
        addresses:
          - 8.8.8.8
          - 8.8.4.4
```

### 権限設定

```bash
sudo chmod 600 /etc/netplan/01-netcfg.yaml
```

### Netplanの設定を再適用

```bash
sudo netplan apply
```

> **Tips**
>
> SSH 越しにリモートのサーバーをいじるときは、`sudo netplan try` のほうが安全です。設定を適用したうえで 120 秒以内に Enter を押さなければ<strong>自動で元に戻る</strong>ので、設定ミスで接続が切れても復旧してくれます。ありがたい。

### 最終確認

```bash
resolvectl status

Global
         Protocols: -LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported
  resolv.conf mode: uplink

Link 2 (enp0s1)
    Current Scopes: DNS
         Protocols: +DefaultRoute -LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported
       DNS Servers: 8.8.8.8 8.8.4.4 192.168.64.1 fe80::6c7e:67ff:fead:cf64

Link 3 (docker0)
    Current Scopes: none
         Protocols: -DefaultRoute -LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported
```

見るのは `Global` じゃなくて、<strong>実際に使っているインターフェース</strong>（ここでは `Link 2 (enp0s1)`）の `DNS Servers` の方です。Global が空でも、Link 側に出ていれば名前解決は動きます。`Current Scopes: DNS` になっていれば、そのリンクで DNS を引ける状態です。

> **注意**
>
> <strong>設定したはずの DNS の後ろに、覚えのない IP が並ぶことがあります。</strong>上の実行例でも、指定してない `192.168.64.1` が付いてます。これは DHCP が配ってきた DNS が追加されているからみたいです。指定したものだけ使いたい場合は、netplan 側で DHCP 由来の DNS を無視させればOKです。

```javascript
dhcp4: yes
dhcp4-overrides:
  use-dns: no
```

## まとめ

DNSの設定って結構見落としがちで、なんでうまく通信できないんだろう? みたいな原因は大抵ここら辺だなって設定してて思いました...

ポイントは下記の3つです。

- `/etc/resolv.conf` を直接編集しても戻る。<strong>上流の netplan に書く</strong>
- パスは `/etc/netplan/`。ファイル名は環境によって違うので `ls` で確認する
- 反映確認は `resolvectl status` の <strong>Link 側</strong>を見る

## 参考リンク

- [Netplan 公式ドキュメント](<https://netplan.readthedocs.io/en/stable/>)
- [systemd-resolved の man ページ](<https://www.freedesktop.org/software/systemd/man/latest/systemd-resolved.service.html>)
