// ページの見た目を作るコードの番号（#818）。deploy.yml がビルドの前に、src・libs・styles などの中身から作った値で上書きする。
// 番号が変わったデプロイのあとだけ、worker/deployed.js がページのキャッシュを消す
export const PAGE_REVISION = 'local';
