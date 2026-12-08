import 'server-only';

export { apiBaseUrl } from './api/base-url';

/** Cookies are marked Secure outside development, where the site runs on plain http://localhost. */
export const SECURE_COOKIES = process.env.NODE_ENV === 'production';
