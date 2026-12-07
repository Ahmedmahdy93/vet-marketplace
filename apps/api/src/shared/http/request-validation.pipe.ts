import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import { normalizeDeep } from '@vet/i18n';

type Schema = NonNullable<ArgumentMetadata['schema']>;
type ValidateResult = Awaited<ReturnType<Schema['~standard']['validate']>>;
/** One issue as the Standard Schema spec defines it; Zod adds `code`, `expected`, `minimum` and so on. */
export type SchemaIssue = NonNullable<ValidateResult['issues']>[number];

/** Thrown by the pipe; ProblemDetailsFilter turns it into 422 common.validation_failed. */
export class RequestValidationError extends Error {
  override readonly name = 'RequestValidationError';

  constructor(
    readonly issues: readonly SchemaIssue[],
    readonly input: unknown,
  ) {
    super('Request validation failed');
  }
}

/**
 * Validates every parameter declared with a schema, such as `@Body({ schema: CreateOrder })`.
 * Text is normalised first (NFC, Arabic-Indic digits to ASCII), so "٠١٠..." passes a phone
 * check. Schemas should be `z.strictObject(...)`, so unknown fields are rejected.
 */
@Injectable()
export class RequestValidationPipe implements PipeTransform {
  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const schema = metadata.schema;
    if (!schema) return value;
    const input = normalizeDeep(metadata.type === 'query' ? withoutLanguageParam(value) : value);
    const result = await schema['~standard'].validate(input);
    if (result.issues) throw new RequestValidationError(result.issues, input);
    return result.value;
  }
}

/** `lang` belongs to every route (it picks the response language), so no strict query schema sees it. */
function withoutLanguageParam(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const rest: Record<string, unknown> = { ...value };
  delete rest.lang;
  return rest;
}
