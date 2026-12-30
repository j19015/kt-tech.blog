/**
 * 記事本文に埋め込む図解（SVG）の定義。
 *
 * Notion 記事本文に `:::figure{id="gatekeeper-keys"}` と1行書くと、
 * blogs/[blogId]/page.tsx がここの SVG に差し替える。
 *
 * ルール:
 * - 色は直書きせず、markdown.css の CSS 変数を参照するクラス（fig-*）を使う。
 *   これでブログのライト/ダーク切り替えにそのまま追従する。
 * - 文字は 11〜13px 相当。説明文は図に入れず caption に書く。
 * - <style> や <script> は入れない（本文 HTML にそのまま挿入されるため）。
 */

export type Figure = {
  /** 図の下に出る説明。 */
  caption: string;
  /** SVG 本体。読み上げ用の説明は svg の aria-label に書く。 */
  svg: string;
};

const arrowDefs = (idPrefix: string) => `
  <defs>
    <marker id="${idPrefix}-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor"></path>
    </marker>
    <marker id="${idPrefix}-deny" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" class="fig-f-deny"></path>
    </marker>
    <marker id="${idPrefix}-allow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" class="fig-f-allow"></path>
    </marker>
    <marker id="${idPrefix}-accent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" class="fig-f-accent"></path>
    </marker>
  </defs>`;

export const figures: Record<string, Figure> = {
  'gatekeeper-keys': {
    caption:
      '鍵の置き場所が変わるだけで、事故の上限が変わる。門番は「リポジトリAのイシューは読める／ソースコードは読めない／プルリクの統合は人間の承認が要る」といった粒度で線を引ける。',
    svg: `<svg viewBox="0 0 760 330" role="img" aria-label="従来はAIエージェントがAPIキーを直接持ち外部サービスの全権限に届くのに対し、Cloudflare OSでは鍵をGatekeeperが保持し、エージェントは限定された操作だけを依頼できるという対比図">
      ${arrowDefs('gk')}
      <line x1="380" y1="20" x2="380" y2="310" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="30" y="38" class="fig-t-deny fig-label">これまで</text>

      <rect x="30" y="60" width="150" height="58" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="105" y="85" text-anchor="middle" font-size="13" fill="currentColor">AIエージェント</text>
      <text x="105" y="104" text-anchor="middle" font-size="11.5" class="fig-t-deny">🔑 APIキーを保持</text>

      <line x1="105" y1="118" x2="105" y2="188" class="fig-s-deny" stroke-width="2" marker-end="url(#gk-deny)"></line>
      <text x="117" y="158" font-size="11.5" class="fig-t-deny">全権限で直接呼ぶ</text>

      <rect x="30" y="190" width="300" height="58" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="180" y="215" text-anchor="middle" font-size="13" fill="currentColor">外部サービス（GitHub / Google / Slack …）</text>
      <text x="180" y="234" text-anchor="middle" font-size="11.5" fill="currentColor" opacity=".72">できることは、キーの権限すべて</text>

      <text x="30" y="285" font-size="11.5" class="fig-t-deny">誤作動・乗っ取り = 鍵の権限がそのまま実行される</text>

      <text x="420" y="38" class="fig-t-allow fig-label">Cloudflare OS</text>

      <rect x="420" y="60" width="150" height="58" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="495" y="85" text-anchor="middle" font-size="13" fill="currentColor">AIエージェント</text>
      <text x="495" y="104" text-anchor="middle" font-size="11.5" fill="currentColor" opacity=".72">鍵を持たない</text>

      <line x1="495" y1="118" x2="495" y2="148" stroke="currentColor" stroke-width="2" marker-end="url(#gk-ink)"></line>
      <text x="507" y="139" font-size="11.5" fill="currentColor">「イシュー一覧を出して」</text>

      <rect x="420" y="150" width="300" height="58" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="570" y="175" text-anchor="middle" font-size="13" class="fig-t-allow">Gatekeeper（門番）</text>
      <text x="570" y="194" text-anchor="middle" font-size="11.5" class="fig-t-allow">🔑 鍵はここ / 範囲を検査 / 記録を残す</text>

      <line x1="495" y1="208" x2="495" y2="248" class="fig-s-allow" stroke-width="2" marker-end="url(#gk-allow)"></line>
      <text x="507" y="233" font-size="11.5" class="fig-t-allow">許可された1リポジトリだけ</text>

      <rect x="420" y="250" width="300" height="46" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="570" y="278" text-anchor="middle" font-size="13" fill="currentColor">外部サービス</text>
    </svg>`,
  },

  'observation-log': {
    caption:
      '成果物は「どのデータから生まれたか」を忘れない。共有のたびに、受け取る側の権限が元データに対して問い直される。',
    svg: `<svg viewBox="0 0 760 245" role="img" aria-label="エージェントが機密テーブルを読んで作ったダッシュボードには読んだ記録が付随し、権限のない同僚が開こうとするとGatekeeperが再検証して表示を止める流れの図">
      ${arrowDefs('ob')}

      <rect x="24" y="60" width="130" height="56" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="89" y="84" text-anchor="middle" font-size="12.5" fill="currentColor">機密テーブル</text>
      <text x="89" y="102" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">Aさんだけ閲覧可</text>

      <line x1="154" y1="88" x2="212" y2="88" stroke="currentColor" stroke-width="1.8" marker-end="url(#ob-ink)"></line>
      <text x="183" y="78" text-anchor="middle" font-size="11" fill="currentColor">読む</text>

      <rect x="214" y="60" width="120" height="56" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="274" y="92" text-anchor="middle" font-size="12.5" fill="currentColor">エージェント</text>

      <line x1="334" y1="88" x2="392" y2="88" stroke="currentColor" stroke-width="1.8" marker-end="url(#ob-ink)"></line>
      <text x="363" y="78" text-anchor="middle" font-size="11" fill="currentColor">作る</text>

      <rect x="394" y="50" width="160" height="76" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="474" y="76" text-anchor="middle" font-size="12.5" fill="currentColor">ダッシュボード</text>
      <text x="474" y="97" text-anchor="middle" font-size="11" class="fig-t-accent">観測記録が付随</text>
      <text x="474" y="114" text-anchor="middle" font-size="11" class="fig-t-accent" opacity=".85">「機密テーブルを見た」</text>

      <line x1="554" y1="88" x2="612" y2="88" stroke="currentColor" stroke-width="1.8" marker-end="url(#ob-ink)"></line>
      <text x="583" y="78" text-anchor="middle" font-size="11" fill="currentColor">共有</text>

      <rect x="614" y="60" width="120" height="56" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="674" y="84" text-anchor="middle" font-size="12.5" fill="currentColor">同僚Bさん</text>
      <text x="674" y="102" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">権限なし</text>

      <path d="M 674 126 L 674 166 L 474 166 L 474 142" fill="none" class="fig-s-deny" stroke-width="1.8" marker-end="url(#ob-deny)"></path>
      <text x="474" y="190" text-anchor="middle" font-size="11.5" class="fig-t-deny">開こうとした瞬間、Gatekeeperが元データへの権限を再検証</text>
      <text x="474" y="210" text-anchor="middle" font-size="11.5" class="fig-t-deny">→ 権限がなければ中身は出てこない</text>
    </svg>`,
  },

  'figure-pipeline': {
    caption:
      'SVG は markdown-it を通さない。プレースホルダーに退避しておき、本文が HTML になったあとで差し戻す。これで整形に壊されず、色だけ CSS 変数に委ねられる。',
    svg: `<svg viewBox="0 0 720 450" role="img" aria-label="Notionに1行書いた図解マーカーが、Markdown化・プレースホルダーへの退避・markdown-itによるHTML化・SVGへの差し戻しという順で処理され、最終的にテーマ追従するfigureになるまでの流れ図">
      ${arrowDefs('pl')}

      <rect x="40" y="16" width="300" height="56" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="190" y="40" text-anchor="middle" font-size="12.5" fill="currentColor">Notion の本文に 1 行</text>
      <text x="190" y="59" text-anchor="middle" font-size="11" class="fig-t-accent fig-label">:::figure{id="..."}</text>

      <line x1="190" y1="72" x2="190" y2="104" stroke="currentColor" stroke-width="1.8" marker-end="url(#pl-ink)"></line>
      <text x="360" y="94" font-size="11.5" fill="currentColor" opacity=".8">libs/notion.ts が Markdown 化</text>

      <rect x="40" y="106" width="300" height="46" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="190" y="134" text-anchor="middle" font-size="12.5" fill="currentColor">Markdown 文字列</text>

      <line x1="190" y1="152" x2="190" y2="184" stroke="currentColor" stroke-width="1.8" marker-end="url(#pl-ink)"></line>
      <text x="360" y="174" font-size="11.5" fill="currentColor" opacity=".8">SVG は通さず、印だけ残して退避</text>

      <rect x="40" y="186" width="300" height="46" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="190" y="214" text-anchor="middle" font-size="12" class="fig-t-allow fig-label">FIGURE_PLACEHOLDER_0</text>

      <line x1="190" y1="232" x2="190" y2="264" stroke="currentColor" stroke-width="1.8" marker-end="url(#pl-ink)"></line>
      <text x="360" y="254" font-size="11.5" fill="currentColor" opacity=".8">markdown-it が本文を HTML 化</text>

      <rect x="40" y="266" width="300" height="46" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="190" y="294" text-anchor="middle" font-size="12.5" fill="currentColor">HTML（印はそのまま残る）</text>

      <line x1="190" y1="312" x2="190" y2="344" stroke="currentColor" stroke-width="1.8" marker-end="url(#pl-ink)"></line>
      <text x="360" y="334" font-size="11.5" fill="currentColor" opacity=".8">印を SVG に差し戻す</text>

      <rect x="40" y="346" width="300" height="64" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="190" y="372" text-anchor="middle" font-size="12.5" fill="currentColor">figure + SVG</text>
      <text x="190" y="392" text-anchor="middle" font-size="11" class="fig-t-accent">色は CSS 変数 → ライト / ダークに追従</text>
    </svg>`,
  },

  'multiplexer-layers': {
    caption:
      'tmux と herdr は同じ枠に収まるので入れ替えるだけで済む。cmux は上の2層を1つのアプリとして持つため、選んだ時点で Ghostty を手放すことになる。色を付けた枠が、選択によって置き換わる部分。',
    svg: `<svg viewBox="0 0 760 300" role="img" aria-label="tmuxとherdrはマルチプレクサ層だけを入れ替えるのに対し、cmuxはターミナルエミュレータとマルチプレクサの2層を1つのアプリとして持つことを示す対比図">
      ${arrowDefs('mx')}
      <line x1="384" y1="14" x2="384" y2="272" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">A. 中身だけ入れ替える</text>

      <rect x="24" y="34" width="344" height="48" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="196" y="56" text-anchor="middle" font-size="12.5" fill="currentColor">Ghostty</text>
      <text x="196" y="73" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">ターミナルエミュレータ（そのまま）</text>

      <rect x="24" y="96" width="344" height="62" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="196" y="120" text-anchor="middle" font-size="13" class="fig-t-accent">tmux ⇄ herdr</text>
      <text x="196" y="140" text-anchor="middle" font-size="11" class="fig-t-accent" opacity=".85">マルチプレクサ（ここだけ交換）</text>

      <rect x="24" y="172" width="166" height="48" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="107" y="201" text-anchor="middle" font-size="12" fill="currentColor">claude</text>
      <rect x="202" y="172" width="166" height="48" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="285" y="201" text-anchor="middle" font-size="12" fill="currentColor">zsh</text>

      <text x="24" y="246" font-size="11.5" fill="currentColor" opacity=".8">SSH 先でも動く / Linux でも動く</text>

      <text x="400" y="22" font-size="12.5" fill="currentColor" class="fig-label">B. ターミナルごと乗り換える</text>

      <rect x="400" y="34" width="336" height="124" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="568" y="76" text-anchor="middle" font-size="13" class="fig-t-accent">cmux</text>
      <text x="568" y="97" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">libghostty を内蔵</text>
      <text x="568" y="128" text-anchor="middle" font-size="11" class="fig-t-accent" opacity=".85">上の2層を1つのアプリが持つ</text>

      <rect x="400" y="172" width="160" height="48" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="480" y="201" text-anchor="middle" font-size="12" fill="currentColor">claude</text>
      <rect x="576" y="172" width="160" height="48" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="656" y="201" text-anchor="middle" font-size="12" fill="currentColor">埋め込みブラウザ</text>

      <text x="400" y="246" font-size="11.5" fill="currentColor" opacity=".8">macOS のアプリ / SSH 先には cmux ssh で入る</text>
    </svg>`,
  },

  'multiplexer-axis': {
    caption:
      '同じ層にいても向いている先が違う。tmux が中央なのは劣っているからではなく、エージェントという概念を持たない汎用ツールだから。縦位置に意味はなく、ラベルの重なりを避けているだけ。',
    svg: `<svg viewBox="0 0 760 180" role="img" aria-label="人間が操作しやすい方向とエージェントが操作しやすい方向の軸上に、cmuxが人間寄り、herdrがエージェント寄り、tmuxが中央に位置することを示す図">
      ${arrowDefs('ax')}

      <line x1="90" y1="104" x2="670" y2="104" stroke="currentColor" stroke-width="1.5" opacity=".45" marker-end="url(#ax-ink)" marker-start="url(#ax-ink)"></line>

      <text x="90" y="130" font-size="11.5" fill="currentColor" opacity=".8">人間が操作しやすい</text>
      <text x="670" y="130" text-anchor="end" font-size="11.5" fill="currentColor" opacity=".8">エージェントが操作しやすい</text>

      <circle cx="176" cy="104" r="6" fill="currentColor"></circle>
      <line x1="176" y1="98" x2="176" y2="72" stroke="currentColor" stroke-width="1.5"></line>
      <text x="176" y="62" text-anchor="middle" font-size="13" fill="currentColor" class="fig-label">cmux</text>
      <text x="176" y="42" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">縦タブ・通知・埋め込みブラウザ</text>

      <circle cx="380" cy="104" r="6" fill="currentColor"></circle>
      <line x1="380" y1="110" x2="380" y2="140" stroke="currentColor" stroke-width="1.5"></line>
      <text x="380" y="158" text-anchor="middle" font-size="13" fill="currentColor" class="fig-label">tmux</text>
      <text x="380" y="175" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">どちらにも特化しない汎用ツール</text>

      <circle cx="588" cy="104" r="6" fill="currentColor"></circle>
      <line x1="588" y1="98" x2="588" y2="72" stroke="currentColor" stroke-width="1.5"></line>
      <text x="588" y="62" text-anchor="middle" font-size="13" fill="currentColor" class="fig-label">herdr</text>
      <text x="588" y="42" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">状態検知・待機 API・エージェント間の連携</text>
    </svg>`,
  },

  'herdr-selfmatch': {
    caption:
      'pane run はコマンド文字列をペインに打ち込むので、その文字列自体が画面に残る。待ち受ける語がコマンドに含まれていると、実行前のエコーに当たって即座に成功が返る。出力にしか現れない値を待つか、行頭・行末のアンカーを付けて回避する。',
    svg: `<svg viewBox="0 0 760 252" role="img" aria-label="herdrのwait-outputがコマンド自身のエコーにマッチして、実行完了を待たずに0.08秒で返ってしまう仕組みを示した図">
      ${arrowDefs('sm')}

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">1. pane run が送る文字列</text>
      <rect x="24" y="32" width="420" height="38" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="40" y="56" font-size="12.5" fill="currentColor">sleep 5 &amp;&amp; echo <tspan class="fig-t-deny">MARKER</tspan></text>
      <text x="456" y="56" font-size="11.5" fill="currentColor" opacity=".72">MARKER で待つ、と指定したつもり</text>

      <text x="24" y="102" font-size="12.5" fill="currentColor" class="fig-label">2. ペインの画面に出るもの</text>
      <rect x="24" y="112" width="712" height="88" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".45"></rect>

      <text x="44" y="142" font-size="12" fill="currentColor" opacity=".85">% sleep 5 &amp;&amp; echo <tspan class="fig-t-deny">MARKER</tspan></text>
      <line x1="300" y1="138" x2="340" y2="138" class="fig-s-deny" stroke-width="1.8" marker-end="url(#sm-deny)"></line>
      <text x="352" y="142" font-size="11.5" class="fig-t-deny">コマンド自体のエコー。送った瞬間に出る</text>
      <text x="352" y="160" font-size="11" class="fig-t-deny" opacity=".85">wait-output はここに当たり、t=0.08s で返る</text>

      <text x="44" y="184" font-size="12" class="fig-t-allow">MARKER</text>
      <line x1="300" y1="180" x2="340" y2="180" class="fig-s-allow" stroke-width="1.8" marker-end="url(#sm-allow)"></line>
      <text x="352" y="184" font-size="11.5" class="fig-t-allow">本当の実行結果。t=5s に出る</text>

      <text x="24" y="234" font-size="12" class="fig-t-deny">→ 5秒待つつもりが、実行前に「完了」が返る</text>
    </svg>`,
  },

  'ghostty-gap': {
    caption:
      'Ghostty はタブも分割も持っているので、見た目の用途ではマルチプレクサが要らない。足りないのは「閉じても生き残ること」と「外から操作できること」の2つで、tmux と herdr はここを埋めるために乗せる。',
    svg: `<svg viewBox="0 0 760 296" role="img" aria-label="Ghosttyが持つ描画・タブ・分割と、持っていないプロセス永続化・外部からの制御・エージェント状態監視を対比し、後者をtmuxやherdrが埋めることを示す図">
      ${arrowDefs('gg')}

      <text x="24" y="20" font-size="12.5" fill="currentColor" class="fig-label">Ghostty が持っているもの</text>
      <rect x="24" y="32" width="330" height="150" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="189" y="58" text-anchor="middle" font-size="13" fill="currentColor">Ghostty</text>
      <text x="44" y="86" font-size="12" fill="currentColor" opacity=".8">・GPU による高速描画</text>
      <text x="44" y="110" font-size="12" fill="currentColor" opacity=".8">・タブ</text>
      <text x="44" y="134" font-size="12" fill="currentColor" opacity=".8">・ペイン分割</text>
      <text x="44" y="158" font-size="12" fill="currentColor" opacity=".8">・フォント / テーマ / 設定</text>

      <text x="24" y="206" font-size="11.5" fill="currentColor" opacity=".7">画面を分けるだけなら、これで足りる</text>

      <text x="400" y="20" font-size="12.5" class="fig-t-accent fig-label">Ghostty の外にあるもの</text>

      <rect x="400" y="32" width="336" height="42" rx="4" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="416" y="58" font-size="12.5" class="fig-t-accent">プロセスの永続化（閉じると中身も死ぬ）</text>

      <rect x="400" y="86" width="336" height="42" rx="4" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="416" y="112" font-size="12.5" class="fig-t-accent">外からの操作（入力を送る / 画面を読む）</text>

      <rect x="400" y="140" width="336" height="42" rx="4" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="416" y="166" font-size="12.5" class="fig-t-accent">エージェントの状態を知る</text>

      <line x1="568" y1="182" x2="568" y2="216" class="fig-s-accent" stroke-width="2" marker-end="url(#gg-accent)"></line>
      <text x="568" y="240" text-anchor="middle" font-size="12.5" class="fig-t-accent">この3つを埋めるために tmux / herdr を乗せる</text>
      <text x="568" y="262" text-anchor="middle" font-size="11.5" fill="currentColor" opacity=".7">（3つ目まで要るなら herdr、1つ目だけなら tmux で足りる）</text>
    </svg>`,
  },

  'terminal-stack-layout': {
    caption:
      'Ghostty はウィンドウを描くだけで、中身は herdr が持つ。Claude Code を herdr のペイン内で起動すると HERDR_ENV=1 が入り、エージェント自身が隣のペインを作って開発サーバーを走らせたり、その出力を読んだりできるようになる。',
    svg: `<svg viewBox="0 0 760 300" role="img" aria-label="Ghosttyのウィンドウの中でherdrが動き、サイドバーにエージェント状態、ペインにClaude Codeと開発サーバーとログが並ぶ実際の画面構成図">
      ${arrowDefs('tl')}

      <text x="24" y="20" font-size="12.5" fill="currentColor" class="fig-label">Ghostty のウィンドウ（描画だけを担当）</text>
      <rect x="24" y="30" width="712" height="196" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"></rect>

      <text x="40" y="52" font-size="11.5" class="fig-t-accent">herdr（この中身ぜんぶ。Ghostty を閉じても生きている）</text>
      <rect x="40" y="60" width="680" height="152" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>

      <rect x="52" y="72" width="118" height="128" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"></rect>
      <text x="111" y="92" text-anchor="middle" font-size="11" fill="currentColor" opacity=".75">サイドバー</text>
      <text x="64" y="116" font-size="11" class="fig-t-allow">● working</text>
      <text x="64" y="138" font-size="11" class="fig-t-deny">● blocked</text>
      <text x="64" y="160" font-size="11" fill="currentColor" opacity=".6">● idle</text>
      <text x="111" y="186" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".6">状態が一目で分かる</text>

      <rect x="182" y="72" width="252" height="128" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="308" y="120" text-anchor="middle" font-size="13" fill="currentColor">claude</text>
      <text x="308" y="142" text-anchor="middle" font-size="11" class="fig-t-accent">HERDR_ENV=1</text>
      <text x="308" y="164" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">ここで起動するのが肝</text>

      <rect x="446" y="72" width="262" height="58" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="577" y="97" text-anchor="middle" font-size="12" fill="currentColor">npm run dev</text>
      <text x="577" y="116" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">エージェントが自分で立てた</text>

      <rect x="446" y="142" width="262" height="58" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="577" y="167" text-anchor="middle" font-size="12" fill="currentColor">shell / ログ</text>
      <text x="577" y="186" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">人が見る用</text>

      <path d="M 434 110 L 444 110" stroke="currentColor" stroke-width="1.5" marker-end="url(#tl-ink)"></path>
      <path d="M 434 130 C 440 130, 440 168, 444 168" fill="none" stroke="currentColor" stroke-width="1.5" marker-end="url(#tl-ink)"></path>

      <text x="24" y="252" font-size="11.5" fill="currentColor" opacity=".8">エージェントが自分でペインを割り、コマンドを流し、出力を文字列で待って読む</text>
      <text x="24" y="274" font-size="11.5" fill="currentColor" opacity=".8">→ SSH 先など herdr が無い環境では、同じ役割を tmux が担う（send-keys / capture-pane）</text>
    </svg>`,
  },

  'rc-where-it-runs': {
    caption:
      '同じ claude.ai/code の画面でも、実行される場所が違う。Remote Control は手元の claude プロセスがそのまま動き続け、スマホやブラウザはその窓になる。接続は手元から外向きに張るので、マシン側でポートを開ける必要はない。',
    svg: `<svg viewBox="0 0 760 320" role="img" aria-label="Remote Controlはスマホやブラウザからの操作をAnthropic API経由で手元のマシンのclaudeプロセスに届けて実行するのに対し、Claude Code on the webはAnthropicのクラウド上で実行され手元のマシンを必要としないという対比図">
      ${arrowDefs('rcw')}
      <line x1="384" y1="14" x2="384" y2="300" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="22" font-size="12.5" class="fig-t-accent fig-label">Remote Control</text>

      <rect x="24" y="34" width="344" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="196" y="61" text-anchor="middle" font-size="12.5" fill="currentColor">スマホ / ブラウザ（claude.ai/code）</text>

      <line x1="196" y1="78" x2="196" y2="102" stroke="currentColor" stroke-width="1.5" marker-end="url(#rcw-ink)"></line>

      <rect x="24" y="104" width="344" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="196" y="131" text-anchor="middle" font-size="12.5" fill="currentColor">Anthropic API（中継するだけ）</text>

      <line x1="196" y1="182" x2="196" y2="150" class="fig-s-accent" stroke-width="2" marker-end="url(#rcw-ink)"></line>
      <text x="208" y="170" font-size="11" class="fig-t-accent">接続は手元から張る</text>

      <rect x="24" y="184" width="344" height="80" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="196" y="210" text-anchor="middle" font-size="13" class="fig-t-accent">手元のマシン（claude プロセス）</text>
      <text x="196" y="231" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">ファイルシステム・MCP・プロジェクト設定</text>
      <text x="196" y="250" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">コマンドが実際に走るのはここ</text>

      <text x="24" y="288" font-size="11.5" fill="currentColor" opacity=".8">外向き HTTPS だけ。マシンでポートは開かない</text>

      <text x="400" y="22" font-size="12.5" fill="currentColor" class="fig-label">Claude Code on the web</text>

      <rect x="400" y="34" width="336" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="568" y="61" text-anchor="middle" font-size="12.5" fill="currentColor">スマホ / ブラウザ（claude.ai/code）</text>

      <line x1="568" y1="78" x2="568" y2="102" stroke="currentColor" stroke-width="1.5" marker-end="url(#rcw-ink)"></line>

      <rect x="400" y="104" width="336" height="80" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="568" y="130" text-anchor="middle" font-size="13" fill="currentColor">Anthropic のクラウド環境</text>
      <text x="568" y="151" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">コンテナを立ててリポジトリを clone</text>
      <text x="568" y="170" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">コマンドが実際に走るのはここ</text>

      <rect x="400" y="204" width="336" height="60" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 4" opacity=".45"></rect>
      <text x="568" y="230" text-anchor="middle" font-size="12" fill="currentColor" opacity=".55">手元のマシン</text>
      <text x="568" y="249" text-anchor="middle" font-size="11" fill="currentColor" opacity=".5">起動していなくてよい</text>

      <text x="400" y="288" font-size="11.5" fill="currentColor" opacity=".8">ローカルの MCP や未コミットの変更には届かない</text>
    </svg>`,
  },

  'rc-server-spawn': {
    caption:
      'サーバーモードは1つのプロセスが複数セッションを抱える。--spawn=worktree なら、スマホから増やしたセッションはそれぞれ別の git worktree に降りるので、同じリポジトリを並行で触っても衝突しない。',
    svg: `<svg viewBox="0 0 760 336" role="img" aria-label="claude.ai/codeやClaudeアプリから作った複数のセッションが、手元の1つのclaude remote-controlプロセスにぶら下がり、spawnがworktreeモードのときはそれぞれ独立したgit worktreeに割り当てられることを示す図">
      ${arrowDefs('rcs')}

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">claude.ai/code・Claude アプリから増やす</text>

      <rect x="60" y="34" width="180" height="40" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="150" y="59" text-anchor="middle" font-size="12" fill="currentColor">セッション A</text>

      <rect x="290" y="34" width="180" height="40" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="380" y="59" text-anchor="middle" font-size="12" fill="currentColor">セッション B</text>

      <rect x="520" y="34" width="180" height="40" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="610" y="59" text-anchor="middle" font-size="12" fill="currentColor">セッション C</text>

      <line x1="150" y1="74" x2="150" y2="112" stroke="currentColor" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>
      <line x1="380" y1="74" x2="380" y2="112" stroke="currentColor" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>
      <line x1="610" y1="74" x2="610" y2="112" stroke="currentColor" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>

      <rect x="60" y="114" width="640" height="66" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="380" y="141" text-anchor="middle" font-size="13" class="fig-t-accent">claude remote-control --spawn=worktree</text>
      <text x="380" y="164" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">手元のマシンで動く1プロセス／既定で最大32セッションまで</text>

      <line x1="150" y1="180" x2="150" y2="216" class="fig-s-accent" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>
      <line x1="380" y1="180" x2="380" y2="216" class="fig-s-accent" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>
      <line x1="610" y1="180" x2="610" y2="216" class="fig-s-accent" stroke-width="1.5" marker-end="url(#rcs-ink)"></line>

      <rect x="60" y="218" width="180" height="66" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="150" y="243" text-anchor="middle" font-size="11.5" fill="currentColor">worktrees/bridge-A</text>
      <text x="150" y="264" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">専用ブランチで作業</text>

      <rect x="290" y="218" width="180" height="66" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="380" y="243" text-anchor="middle" font-size="11.5" fill="currentColor">worktrees/bridge-B</text>
      <text x="380" y="264" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">専用ブランチで作業</text>

      <rect x="520" y="218" width="180" height="66" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="610" y="243" text-anchor="middle" font-size="11.5" fill="currentColor">worktrees/bridge-C</text>
      <text x="610" y="264" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">専用ブランチで作業</text>

      <text x="60" y="310" font-size="11.5" fill="currentColor" opacity=".8">起動時に作られる1つ目のセッションだけは、worktree ではなくカレントディレクトリに残る</text>
      <text x="60" y="330" font-size="11.5" fill="currentColor" opacity=".8">--spawn=same-dir なら全セッションが同じディレクトリを共有する（衝突しうる）</text>
    </svg>`,
  },

  'herdr-agent-state': {
    caption:
      'herdr が持っているのは、ペインごとの agent_status という1つの値。これがタブ・ワークスペースへと「一番強い状態」で集約されるので、サイドバーを見れば手を止めているエージェントが一目で分かる。tmux にはこの層が無いので、同じことをやるには画面の静止などから自分で推測することになる。',
    svg: `<svg viewBox="0 -18 760 358" role="img" aria-label="herdrのagent_statusがunknownからidle・working・done・blockedへ遷移する様子と、ペインの状態がタブそしてワークスペースへ集約される構造を示した図">
      ${arrowDefs('has')}

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">ペインごとに付く状態</text>

      <rect x="24" y="34" width="104" height="38" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 4" opacity=".6"></rect>
      <text x="76" y="58" text-anchor="middle" font-size="12" fill="currentColor" opacity=".7">unknown</text>

      <line x1="128" y1="53" x2="164" y2="53" stroke="currentColor" stroke-width="1.5" marker-end="url(#has-ink)"></line>
      <text x="146" y="44" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">起動</text>

      <rect x="166" y="34" width="104" height="38" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="218" y="58" text-anchor="middle" font-size="12.5" class="fig-t-allow">idle</text>

      <line x1="270" y1="53" x2="306" y2="53" stroke="currentColor" stroke-width="1.5" marker-end="url(#has-ink)"></line>
      <text x="288" y="44" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">投げる</text>

      <rect x="308" y="34" width="104" height="38" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="360" y="58" text-anchor="middle" font-size="12.5" class="fig-t-accent">working</text>

      <line x1="412" y1="53" x2="448" y2="53" stroke="currentColor" stroke-width="1.5" marker-end="url(#has-ink)"></line>

      <rect x="450" y="34" width="104" height="38" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="502" y="58" text-anchor="middle" font-size="12.5" class="fig-t-allow">done</text>

      <path d="M 502 34 C 502 -2, 218 -2, 218 34" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55" marker-end="url(#has-ink)"></path>
      <text x="360" y="-6" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">読み終えたら idle に戻る</text>

      <line x1="360" y1="72" x2="360" y2="132" class="fig-s-deny" stroke-width="2" marker-end="url(#has-deny)"></line>
      <text x="372" y="106" font-size="10.5" class="fig-t-deny">許可待ち・ダイアログ</text>

      <rect x="308" y="134" width="104" height="38" rx="3" fill="none" class="fig-s-deny" stroke-width="2"></rect>
      <text x="360" y="158" text-anchor="middle" font-size="12.5" class="fig-t-deny">blocked</text>

      <text x="450" y="152" font-size="11" fill="currentColor" opacity=".78">人が答えるまで進まない</text>
      <text x="450" y="169" font-size="11" fill="currentColor" opacity=".6">＝ 通知して呼ぶべき状態</text>

      <line x1="24" y1="196" x2="736" y2="196" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="222" font-size="12.5" fill="currentColor" class="fig-label">上位へ集約される</text>

      <rect x="24" y="236" width="150" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="99" y="255" text-anchor="middle" font-size="11.5" fill="currentColor">pane（1エージェント）</text>
      <text x="99" y="272" text-anchor="middle" font-size="10.5" class="fig-t-deny">blocked</text>

      <rect x="196" y="236" width="150" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="271" y="255" text-anchor="middle" font-size="11.5" fill="currentColor">pane</text>
      <text x="271" y="272" text-anchor="middle" font-size="10.5" class="fig-t-accent">working</text>

      <line x1="356" y1="258" x2="392" y2="258" stroke="currentColor" stroke-width="1.5" marker-end="url(#has-ink)"></line>

      <rect x="394" y="236" width="150" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="469" y="255" text-anchor="middle" font-size="11.5" fill="currentColor">tab</text>
      <text x="469" y="272" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".7">配下の状態をまとめる</text>

      <line x1="554" y1="258" x2="590" y2="258" stroke="currentColor" stroke-width="1.5" marker-end="url(#has-ink)"></line>

      <rect x="592" y="236" width="144" height="44" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="664" y="255" text-anchor="middle" font-size="11.5" class="fig-t-accent">workspace</text>
      <text x="664" y="272" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".7">サイドバーに出る</text>

      <text x="24" y="308" font-size="11.5" fill="currentColor" opacity=".8">herdr agent list / herdr agent wait は、この状態をそのまま返す</text>
      <text x="24" y="328" font-size="11.5" fill="currentColor" opacity=".8">herdr agent explain は「どのルールで・何を根拠に」その状態にしたかを返す</text>
    </svg>`,
  },
  'gh-attach-before-after': {
    caption:
      'やっていること自体は変わらない。画像を GitHub のストレージに上げて、返ってきた URL を本文に埋める。違うのは、上段ではその往復をこちらで組み立てる必要があり、ブラウザと GitHub の DOM に依存していたところ。--attach は同じ往復を CLI の中で閉じてしまうので、本文の Markdown をそのまま書いて、同じパスをフラグに渡すだけで済む。',
    svg: `<svg viewBox="0 0 760 300" role="img" aria-label="8月まではブラウザを開いてコメント欄に画像をアップロードしURLを読み取ってからgh pr editで本文を更新していたのに対し、9月以降はgh issue createに--attachを付けるだけで本文のローカルパスがそのままアップロード先のURLに置き換わることを示した対比図">
      ${arrowDefs('gha')}

      <text x="24" y="24" font-size="12.5" fill="currentColor" class="fig-label">〜2026年8月　ブラウザ経由の回り道</text>

      <rect x="24" y="40" width="148" height="52" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="98" y="71" text-anchor="middle" font-size="11.5" fill="currentColor">ローカルの画像</text>

      <line x1="172" y1="66" x2="206" y2="66" stroke="currentColor" stroke-width="1.5" marker-end="url(#gha-ink)"></line>
      <text x="189" y="58" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">渡す</text>

      <rect x="208" y="40" width="148" height="52" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="282" y="62" text-anchor="middle" font-size="11.5" class="fig-t-accent">ブラウザで開いた</text>
      <text x="282" y="79" text-anchor="middle" font-size="11.5" class="fig-t-accent">PR のコメント欄</text>

      <line x1="356" y1="66" x2="390" y2="66" stroke="currentColor" stroke-width="1.5" marker-end="url(#gha-ink)"></line>
      <text x="373" y="58" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">待つ</text>

      <rect x="392" y="40" width="148" height="52" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="466" y="62" text-anchor="middle" font-size="11.5" fill="currentColor">textarea に入る</text>
      <text x="466" y="79" text-anchor="middle" font-size="11" fill="currentColor" opacity=".75">user-attachments の URL</text>

      <line x1="540" y1="66" x2="574" y2="66" stroke="currentColor" stroke-width="1.5" marker-end="url(#gha-ink)"></line>
      <text x="557" y="58" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">読む</text>

      <rect x="576" y="40" width="156" height="52" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="654" y="62" text-anchor="middle" font-size="11.5" fill="currentColor">gh pr edit</text>
      <text x="654" y="79" text-anchor="middle" font-size="11.5" fill="currentColor">で本文を差し替え</text>

      <text x="24" y="114" font-size="11" fill="currentColor" opacity=".78">ログイン済みセッションと、GitHub の DOM（new_comment_field）に依存する</text>
      <text x="24" y="132" font-size="11" fill="currentColor" opacity=".78">コメントは投稿しないので、残った下書きを自分で消す</text>

      <line x1="24" y1="154" x2="736" y2="154" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="184" font-size="12.5" fill="currentColor" class="fig-label">2026年9月〜　gh --attach</text>

      <rect x="24" y="200" width="180" height="52" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="114" y="222" text-anchor="middle" font-size="11.5" fill="currentColor">本文の Markdown</text>
      <text x="114" y="239" text-anchor="middle" font-size="11.5" fill="currentColor">＋ ローカルの画像</text>

      <line x1="204" y1="226" x2="238" y2="226" class="fig-s-allow" stroke-width="2" marker-end="url(#gha-allow)"></line>

      <rect x="240" y="200" width="300" height="52" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="390" y="231" text-anchor="middle" font-size="12" class="fig-t-allow">gh issue create --attach ./shot.png</text>

      <line x1="540" y1="226" x2="574" y2="226" class="fig-s-allow" stroke-width="2" marker-end="url(#gha-allow)"></line>

      <rect x="576" y="200" width="156" height="52" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="654" y="222" text-anchor="middle" font-size="11.5" class="fig-t-allow">本文のパスが</text>
      <text x="654" y="239" text-anchor="middle" font-size="11.5" class="fig-t-allow">その場で URL に変わる</text>

      <text x="24" y="274" font-size="11" fill="currentColor" opacity=".78">1コマンドで完結。50ファイルまで。GitHub Enterprise Server では使えない</text>
    </svg>`,
  },

  'cross-account-watchtower': {
    caption:
      'Remote Control はアカウントの内側までしか届かない。herdr は PTY を掴んでいるだけでアカウントを知らないので、個人アカウントで番犬セッションを1つ開けておけば、そこから境界の向こうのセッションまで手が伸びる。',
    svg: `<svg viewBox="0 0 760 346" role="img" aria-label="個人アカウントと会社アカウントを縦の境界線で左右に分けた図。スマホからの Remote Control は個人アカウント側の番犬セッションには届くが、会社アカウント側のセッションへ向かう線は境界で止められる。番犬セッションは PTY 層で動く herdr を経由し、境界の下をくぐって会社アカウントのセッションに届く">
      ${arrowDefs('xw')}
      <line x1="384" y1="12" x2="384" y2="244" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="26" font-size="12.5" fill="currentColor" class="fig-label">個人アカウント</text>
      <text x="400" y="26" font-size="12.5" fill="currentColor" class="fig-label">会社アカウント</text>

      <rect x="24" y="40" width="154" height="64" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="101" y="68" text-anchor="middle" font-size="13" fill="currentColor">📱 スマホ</text>
      <text x="101" y="88" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">claude.ai/code</text>

      <rect x="400" y="40" width="336" height="64" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="568" y="68" text-anchor="middle" font-size="13" fill="currentColor">会社アカウントのセッション</text>
      <text x="568" y="88" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">Claude Code が複数走っている</text>

      <line x1="178" y1="72" x2="366" y2="72" class="fig-s-deny" stroke-width="2" marker-end="url(#xw-deny)"></line>
      <text x="272" y="60" text-anchor="middle" font-size="11.5" class="fig-t-deny">Remote Control</text>
      <text x="384" y="78" text-anchor="middle" font-size="16" class="fig-t-deny">✕</text>
      <text x="272" y="94" text-anchor="middle" font-size="11" class="fig-t-deny">アカウント境界を越えられない</text>

      <line x1="101" y1="104" x2="101" y2="146" class="fig-s-allow" stroke-width="2" marker-end="url(#xw-allow)"></line>
      <text x="113" y="130" font-size="11" class="fig-t-allow">Remote Control（1つだけ開ける）</text>

      <rect x="24" y="148" width="336" height="70" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="192" y="177" text-anchor="middle" font-size="13" class="fig-t-accent">番犬セッション</text>
      <text x="192" y="199" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">個人アカウントで常駐させておく</text>

      <rect x="24" y="250" width="712" height="80" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="380" y="276" text-anchor="middle" font-size="13" class="fig-t-accent">herdr（ターミナルマルチプレクサ）</text>
      <text x="380" y="296" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">PTY 層で動く ＝ アカウントの区別を持たない</text>

      <path d="M 192 218 L 192 312 L 568 312 L 568 110" fill="none" class="fig-s-allow" stroke-width="2" marker-end="url(#xw-allow)"></path>
      <text x="204" y="240" font-size="11" class="fig-t-allow">herdr を叩く</text>
      <text x="580" y="172" font-size="11" class="fig-t-allow">境界を越えて</text>
      <text x="580" y="190" font-size="11" class="fig-t-allow">全セッションに届く</text>
    </svg>`,
  },

  'herdr-cli-vs-app': {
    caption:
      '名前は似ているが別の製品。CLI は Ghostty の中で動く TUI で、app はウィンドウを持つアプリ。ターミナルを動かす本体も、設定の場所も、操作用のコマンド名も分かれている。app のインストーラは herdr コマンドを触らないので、両方を同時に入れておける。',
    svg: `<svg viewBox="0 0 760 352" role="img" aria-label="左はGhosttyの中でherdrを起動するherdr CLIで、ターミナルはherdrのサーバーが動かし、設定は~/.config/herdr/config.toml、操作用CLIはherdr。右はHerdr.appで、ウィンドウはサイドバーとターミナルを並べるだけ、ターミナルはherdr-core（hc）が動かし、設定は~/.config/herdr-app/以下のJSON、操作用CLIはherdr-app。2つはエージェントを共有しないことを示す対比図">
      ${arrowDefs('hca')}
      <line x1="384" y1="14" x2="384" y2="300" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">herdr CLI（TUI）</text>

      <rect x="24" y="34" width="344" height="112" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="40" y="54" font-size="11.5" fill="currentColor" opacity=".72">Ghostty（ターミナル）</text>
      <rect x="40" y="64" width="312" height="68" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"></rect>
      <text x="196" y="92" text-anchor="middle" font-size="13" fill="currentColor">herdr</text>
      <text x="196" y="114" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">ターミナルの中で herdr と打って起動</text>

      <line x1="196" y1="146" x2="196" y2="178" stroke="currentColor" stroke-width="1.5" marker-end="url(#hca-ink)"></line>
      <text x="208" y="167" font-size="10.5" fill="currentColor" opacity=".6">ターミナルを動かすもの</text>

      <rect x="24" y="180" width="344" height="44" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="196" y="207" text-anchor="middle" font-size="12.5" class="fig-t-accent">herdr のサーバー</text>

      <text x="24" y="272" font-size="11.5" fill="currentColor" opacity=".6">設定</text>
      <text x="100" y="272" font-size="12" fill="currentColor">~/.config/herdr/config.toml</text>
      <text x="24" y="296" font-size="11.5" fill="currentColor" opacity=".6">操作用 CLI</text>
      <text x="100" y="296" font-size="12" fill="currentColor">herdr</text>

      <text x="400" y="22" font-size="12.5" fill="currentColor" class="fig-label">herdr app</text>

      <rect x="400" y="34" width="336" height="112" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="416" y="54" font-size="11.5" fill="currentColor" opacity=".72">Herdr.app（ウィンドウのアプリ）</text>
      <rect x="416" y="64" width="96" height="68" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"></rect>
      <text x="464" y="86" text-anchor="middle" font-size="11" fill="currentColor" opacity=".8">サイドバー</text>
      <text x="464" y="106" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">space と</text>
      <text x="464" y="122" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">エージェント</text>
      <rect x="524" y="64" width="196" height="68" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"></rect>
      <text x="622" y="92" text-anchor="middle" font-size="13" fill="currentColor">ターミナル</text>
      <text x="622" y="114" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">ウィンドウは並べるだけ</text>

      <line x1="568" y1="146" x2="568" y2="178" stroke="currentColor" stroke-width="1.5" marker-end="url(#hca-ink)"></line>
      <text x="580" y="167" font-size="10.5" fill="currentColor" opacity=".6">ターミナルを動かすもの</text>

      <rect x="400" y="180" width="336" height="44" rx="3" fill="none" class="fig-s-accent" stroke-width="2"></rect>
      <text x="568" y="207" text-anchor="middle" font-size="12.5" class="fig-t-accent">herdr-core（コマンドは hc）</text>
      <text x="400" y="244" font-size="11" fill="currentColor" opacity=".72">ウィンドウを閉じても、ターミナルは動き続ける</text>

      <text x="400" y="272" font-size="11.5" fill="currentColor" opacity=".6">設定</text>
      <text x="476" y="272" font-size="12" fill="currentColor">~/.config/herdr-app/ 以下の JSON</text>
      <text x="400" y="296" font-size="11.5" fill="currentColor" opacity=".6">操作用 CLI</text>
      <text x="476" y="296" font-size="12" fill="currentColor">herdr-app</text>

      <line x1="24" y1="314" x2="736" y2="314" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>
      <text x="380" y="340" text-anchor="middle" font-size="12" class="fig-t-deny">✕ エージェントは共有しない（片方で動いているものは、もう片方に出てこない）</text>
    </svg>`,
  },

  'herdr-mod-duplicate': {
    caption:
      '同梱の mod とレイアウトは読み取り専用で、app を起動するたびに丸ごと置き換えられる。なので mod.clone と layout.clone で複製を作り、複製したレイアウトの "mod": "files" を "my-files" に書き換えて自分の mod を参照させる。複製は自分の管理になるので、同梱の Files が更新されても反映されない。',
    svg: `<svg viewBox="0 0 760 358" role="img" aria-label="同梱のmods/filesをmod.cloneでmods/my-filesに、layouts/main.jsonをlayout.cloneでlayouts/my-layout.jsonに複製し、my-layout.jsonの参照先をfilesからmy-filesに書き換える流れ。同梱のmods/files/main.jsを直接編集すると、次の起動で名前-editedに退避されて同梱版に戻ることも示す図">
      ${arrowDefs('hmd')}

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">同梱（起動のたびに置き換わる）</text>
      <text x="476" y="22" font-size="12.5" class="fig-t-allow fig-label">自分の複製</text>

      <rect x="24" y="38" width="260" height="56" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="154" y="62" text-anchor="middle" font-size="12.5" fill="currentColor">mods/files/</text>
      <text x="154" y="81" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">同梱の Files パネル</text>

      <line x1="284" y1="66" x2="474" y2="66" stroke="currentColor" stroke-width="1.5" marker-end="url(#hmd-ink)"></line>
      <text x="379" y="57" text-anchor="middle" font-size="11" fill="currentColor">herdr-app do mod.clone</text>

      <rect x="476" y="38" width="260" height="56" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="606" y="62" text-anchor="middle" font-size="12.5" class="fig-t-allow">mods/my-files/</text>
      <text x="606" y="81" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">自分の Files パネル</text>

      <line x1="154" y1="150" x2="154" y2="96" stroke="currentColor" stroke-width="1.5" opacity=".5" marker-end="url(#hmd-ink)"></line>
      <text x="166" y="127" font-size="10.5" fill="currentColor" opacity=".6">参照</text>

      <line x1="606" y1="150" x2="606" y2="96" class="fig-s-allow" stroke-width="2" marker-end="url(#hmd-allow)"></line>
      <text x="618" y="127" font-size="10.5" class="fig-t-allow">書き換えて参照</text>

      <rect x="24" y="150" width="260" height="60" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"></rect>
      <text x="154" y="175" text-anchor="middle" font-size="12.5" fill="currentColor">layouts/main.json</text>
      <text x="154" y="196" text-anchor="middle" font-size="11" fill="currentColor" opacity=".72">"mod": "files"</text>

      <line x1="284" y1="176" x2="474" y2="176" stroke="currentColor" stroke-width="1.5" marker-end="url(#hmd-ink)"></line>
      <text x="379" y="167" text-anchor="middle" font-size="11" fill="currentColor">herdr-app do layout.clone</text>
      <text x="379" y="194" text-anchor="middle" font-size="10.5" fill="currentColor" opacity=".65">my-layout に切り替わる</text>

      <rect x="476" y="150" width="260" height="60" rx="3" fill="none" class="fig-s-allow" stroke-width="2"></rect>
      <text x="606" y="175" text-anchor="middle" font-size="12.5" class="fig-t-allow">layouts/my-layout.json</text>
      <text x="606" y="196" text-anchor="middle" font-size="11" class="fig-t-allow">"mod": "files" → "my-files"</text>

      <line x1="24" y1="236" x2="736" y2="236" stroke="currentColor" stroke-width="1" stroke-dasharray="3 5" opacity=".3"></line>

      <text x="24" y="262" font-size="12.5" class="fig-t-deny fig-label">直接いじると</text>

      <rect x="24" y="274" width="260" height="50" rx="3" fill="none" class="fig-s-deny" stroke-width="2"></rect>
      <text x="154" y="304" text-anchor="middle" font-size="12" class="fig-t-deny">mods/files/main.js を編集</text>

      <line x1="284" y1="299" x2="474" y2="299" class="fig-s-deny" stroke-width="2" marker-end="url(#hmd-deny)"></line>
      <text x="379" y="290" text-anchor="middle" font-size="11" class="fig-t-deny">次に app を起動</text>

      <rect x="476" y="274" width="260" height="50" rx="3" fill="none" class="fig-s-deny" stroke-width="2"></rect>
      <text x="606" y="294" text-anchor="middle" font-size="11.5" class="fig-t-deny">&lt;name&gt;-edited に退避され</text>
      <text x="606" y="313" text-anchor="middle" font-size="11.5" class="fig-t-deny">同梱版に戻る</text>

      <text x="24" y="348" font-size="11" fill="currentColor" opacity=".78">複製は自分の管理になる。同梱の Files が更新されても反映されない</text>
    </svg>`,
  },

  'herdr-sidebar-collapse-width': {
    caption:
      '折りたたみかどうかはフラグではなく、サイドバーの幅が 160px 未満かどうかで決まる。開閉ボタンは広いときの幅を覚えてから、macOS では 76px、それ以外では 44px まで縮める。macOS だけ広いのは、左上のウィンドウボタン（赤・黄・緑）を収めるため。',
    svg: `<svg viewBox="0 0 760 306" role="img" aria-label="サイドバーの幅の数直線。160pxを境に、未満なら折りたたみ表示、以上なら広い表示になる。開閉ボタンで縮めたときの幅はmacOSが76px、それ以外が44pxであることを示す図">
      ${arrowDefs('hsw')}

      <text x="24" y="22" font-size="12.5" fill="currentColor" class="fig-label">サイドバーの幅で表示が決まる</text>

      <rect x="60" y="38" width="320" height="88" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 4" opacity=".45"></rect>
      <text x="220" y="76" text-anchor="middle" font-size="13" fill="currentColor">折りたたみ表示</text>
      <text x="220" y="98" text-anchor="middle" font-size="11.5" fill="currentColor" opacity=".72">幅 160px 未満</text>

      <rect x="380" y="38" width="320" height="88" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 4" opacity=".45"></rect>
      <text x="540" y="76" text-anchor="middle" font-size="13" fill="currentColor">広い表示</text>
      <text x="540" y="98" text-anchor="middle" font-size="11.5" fill="currentColor" opacity=".72">幅 160px 以上</text>

      <line x1="60" y1="150" x2="712" y2="150" stroke="currentColor" stroke-width="1.5" opacity=".55" marker-end="url(#hsw-ink)"></line>
      <line x1="380" y1="32" x2="380" y2="156" class="fig-s-accent" stroke-width="2"></line>

      <circle cx="148" cy="150" r="4" fill="currentColor"></circle>
      <circle cx="212" cy="150" r="4" fill="currentColor"></circle>
      <circle cx="380" cy="150" r="5" class="fig-t-accent"></circle>

      <text x="60" y="172" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">0</text>
      <text x="148" y="172" text-anchor="middle" font-size="11.5" fill="currentColor">44</text>
      <text x="212" y="172" text-anchor="middle" font-size="11.5" fill="currentColor">76</text>
      <text x="380" y="174" text-anchor="middle" font-size="12.5" class="fig-t-accent">160</text>
      <text x="712" y="172" text-anchor="end" font-size="11" fill="currentColor" opacity=".6">px</text>

      <line x1="212" y1="180" x2="212" y2="198" stroke="currentColor" stroke-width="1" opacity=".5"></line>
      <text x="222" y="202" font-size="11.5" fill="currentColor">76px：macOS。左上のウィンドウボタン（赤・黄・緑）を収める分</text>
      <line x1="148" y1="180" x2="148" y2="224" stroke="currentColor" stroke-width="1" opacity=".5"></line>
      <text x="158" y="228" font-size="11.5" fill="currentColor">44px：macOS 以外</text>

      <text x="24" y="266" font-size="11.5" fill="currentColor" opacity=".8">開閉ボタン：広いときの幅を覚えてから 76px / 44px に縮める。広げるときは覚えた幅に戻す</text>
      <text x="24" y="290" font-size="11.5" fill="currentColor" opacity=".8">端をドラッグして 160px 未満まで狭めても、同じ折りたたみ表示になる</text>
    </svg>`,
  },
};

/**
 * 本文中の `:::figure{id="..."}` にマッチする。
 * 独立した1行だけを対象にするので、文中でこの記法自体を引用しても置換されない。
 */
export const FIGURE_PATTERN = /^:::figure\{id="([^"]+)"\}[ \t]*$/gm;

export function renderFigure(id: string): string | null {
  const fig = figures[id];
  if (!fig) return null;
  return `<figure class="figure"><div class="figure-scroll">${fig.svg}</div><figcaption>${fig.caption}</figcaption></figure>`;
}
