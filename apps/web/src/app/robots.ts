import type { MetadataRoute } from 'next';

/** Staging stays out of search engines; production sets ALLOW_INDEXING=true. */
export default function robots(): MetadataRoute.Robots {
  const indexable = process.env.ALLOW_INDEXING === 'true';
  return { rules: indexable ? { userAgent: '*', allow: '/' } : { userAgent: '*', disallow: '/' } };
}
