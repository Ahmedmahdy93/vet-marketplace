import type { MetadataRoute } from 'next';
import { webUrl } from '@/lib/web-url';

/** Rendered per request, so the environment decides: one image serves staging and production. */
export const dynamic = 'force-dynamic';

/** Staging stays out of search engines; production sets ALLOW_INDEXING=true. */
export default function robots(): MetadataRoute.Robots {
  const indexable = process.env.ALLOW_INDEXING === 'true';
  const base = webUrl();
  return {
    rules: indexable ? { userAgent: '*', allow: '/' } : { userAgent: '*', disallow: '/' },
    ...(indexable && base !== undefined && { sitemap: `${base}/sitemap.xml` }),
  };
}
