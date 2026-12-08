import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/* Before the day only the preview page is open (the home and the city pages send visitors there), so it is the one
   page listed, with the code of conduct. When the day pages open, the home and the city pages join it. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, changeFrequency: 'daily', priority: 1 }, { url: SITE_URL + '/rules', changeFrequency: 'weekly', priority: 0.6 }, { url: SITE_URL + '/faq', changeFrequency: 'weekly', priority: 0.6 }, { url: SITE_URL + '/code-of-conduct', changeFrequency: 'monthly', priority: 0.3 }];
}
