import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// 全ページをリクエストのたびに描画し、鮮度は CDN の Cache-Control で決めている。
// ISR の保存先（R2 など）は使わないので、既定の設定のままにする。
export default defineCloudflareConfig({});
