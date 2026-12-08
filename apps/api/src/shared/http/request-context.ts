import { DEFAULT_LANGUAGE, type Language, type LanguageSource, resolveLanguage } from '@vet/i18n';
import type { NextFunction, Request, Response } from 'express';
import { uuidv7 } from '../ids/uuidv7.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';

/** A client may send its own request id if it is a UUID; anything else gets a fresh UUIDv7. */
const CLIENT_REQUEST_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RequestContext {
  /** Matches the X-Request-Id header and `requestId` in problem details: the support code. */
  requestId: string;
  language: Language;
  languageSource: LanguageSource;
}

interface RequestWithContext extends Request {
  context?: RequestContext;
}

/**
 * Runs first on every request: picks the request id and the language, and sets the headers
 * every response carries (see "Choosing the language" in the architecture doc).
 */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId =
    incoming !== undefined && CLIENT_REQUEST_ID.test(incoming) ? incoming : uuidv7();

  const langParam: unknown = req.query.lang;
  const lang =
    typeof langParam === 'string'
      ? langParam
      : Array.isArray(langParam) && typeof langParam[0] === 'string'
        ? langParam[0]
        : undefined;
  const { language, source } = resolveLanguage({
    lang,
    acceptLanguage: req.header('accept-language'),
  });

  (req as RequestWithContext).context = { requestId, language, languageSource: source };
  res.setHeader(REQUEST_ID_HEADER, requestId);
  res.setHeader('Content-Language', language);
  res.vary('Accept-Language');
  // A response whose language did not come from `lang` must not be shared between users by a cache.
  if (source !== 'query') res.setHeader('Cache-Control', 'private');
  next();
}

export function contextOf(req: Request): RequestContext {
  return (
    (req as RequestWithContext).context ?? {
      requestId: uuidv7(),
      language: DEFAULT_LANGUAGE,
      languageSource: 'default',
    }
  );
}
