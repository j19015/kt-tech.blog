import { siteOgImage } from '@/lib/siteOgImage';
import { SITE_TITLE } from '@/lib/siteCopy';

export const dynamic = 'force-dynamic';
export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  return siteOgImage();
}
