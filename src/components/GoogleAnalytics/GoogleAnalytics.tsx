"use client";

import Script from "next/script";
import { existsGaId, GA_MEASUREMENT_ID } from "@/../libs/gtag";

/**
 * GA4 のタグを読み込む。
 *
 * ページ移動の page_view は、GA4 の拡張計測（ブラウザの履歴の変化）が送る。
 * ここでは page_path を渡さず、移動のたびに config も呼ばない。
 * page_path を渡すと設定に残り、次の移動の page_view に前のページのパスが入るため（#752）。
 * パスは GA4 が送信時の URL（page_location）から取る。
 */
const GoogleAnalytics = () => {
  if (!existsGaId) {
    return null;
  }
  return (
    <>
      <Script
        strategy="lazyOnload"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      />
      <Script id="gtag-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
};

export default GoogleAnalytics;
