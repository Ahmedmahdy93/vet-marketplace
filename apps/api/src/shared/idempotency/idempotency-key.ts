import { applyDecorators, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { DomainError } from '@vet/contracts';
import type { Request, Response } from 'express';
import type { IdempotentResult } from './module-idempotency.js';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
/** Sent on a response that is the saved answer to an earlier request with the same key. */
export const IDEMPOTENT_REPLAYED_HEADER = 'Idempotent-Replayed';

/** 8 to 255 visible ASCII characters: a UUID fits, and so does any client's own scheme. */
export const IDEMPOTENCY_KEY_PATTERN = /^[\x21-\x7E]{8,255}$/;

/**
 * The route's Idempotency-Key header: 400 `common.idempotency_key_missing` without one, 400
 * `common.idempotency_key_invalid` when it is not 8 to 255 visible ASCII characters.
 */
export const IdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const value = context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_KEY_HEADER);
  if (value === undefined || value === '') throw new DomainError('common.idempotency_key_missing');
  if (!IDEMPOTENCY_KEY_PATTERN.test(value)) throw new DomainError('common.idempotency_key_invalid');
  return value;
});

/** Documents the header on a keyed route. */
export const ApiIdempotencyKey = (): MethodDecorator =>
  applyDecorators(
    ApiHeader({
      name: IDEMPOTENCY_KEY_HEADER,
      required: true,
      description:
        'A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After.',
      schema: { type: 'string', minLength: 8, maxLength: 255, pattern: '^[\\x21-\\x7E]+$' },
    }),
  );

/** Sets the saved or new status and the replay header, and answers the body. */
export function idempotentReply<T>(res: Response, result: IdempotentResult<T>): T {
  res.status(result.status);
  if (result.replayed) res.setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
  return result.body;
}
