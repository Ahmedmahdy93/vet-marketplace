import 'server-only';
import { secureCookies } from './web-url';

export { apiBaseUrl } from './api/base-url';

/** Whether cookies are marked Secure: decided by WEB_URL, else by running outside development. */
export const SECURE_COOKIES = secureCookies();
