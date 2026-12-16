import { ApiError, type Problem } from '@/lib/api/problem';

/**
 * What a form action answers. Success usually redirects; actions that stay on the page answer
 * `success`. On failure the form gets the problem, one message per invalid field (from the
 * API's `errors[].pointer`) and the values to show again, never a password.
 */
export type FormStatus<V extends object = Record<string, string>> =
  | { readonly status: 'idle' }
  | { readonly status: 'success'; readonly values?: Partial<V> }
  | {
      readonly status: 'error';
      readonly problem: Problem;
      readonly fields: Readonly<Record<string, string>>;
      readonly values: Partial<V>;
      /** A `messages` key the form shows instead of the problem's own text. */
      readonly messageKey?: string;
    };

export const IDLE = { status: 'idle' } as const satisfies FormStatus;

/** What a form's message components need to know about any `FormStatus`. */
export type FormOutcome =
  { readonly status: 'idle' | 'success' } | { readonly status: 'error'; readonly problem: Problem };

/** `/lines/0/quantity` becomes `lines.0.quantity`; `/identifier` becomes `identifier`. */
export function fieldErrors(problem: Problem): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const error of problem.errors ?? []) {
    if (error.pointer === undefined) continue;
    const name = error.pointer.replace(/^\//, '').replaceAll('/', '.');
    fields[name] ??= error.detail;
  }
  return fields;
}

/** The text fields of a form, trimmed; absent ones stay out. */
export function textValues<K extends string>(
  formData: FormData,
  keys: readonly K[],
): Partial<Record<K, string>> {
  const values: Partial<Record<K, string>> = {};
  for (const key of keys) {
    const value = formData.get(key);
    if (typeof value === 'string') values[key] = value.trim();
  }
  return values;
}

export const text = (formData: FormData, key: string): string => {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
};

/** Turns an ApiError into the form's error state; anything else is rethrown (a redirect, a bug). */
export function failed<V extends object>(
  error: unknown,
  values: Partial<V>,
  messageKey?: string,
): FormStatus<V> {
  if (!(error instanceof ApiError)) throw error;
  return {
    status: 'error',
    problem: error.problem,
    fields: fieldErrors(error.problem),
    values,
    ...(messageKey !== undefined && { messageKey }),
  };
}

/** A form's field errors under the form's own names, the first message per field kept. */
export function renameFieldErrors(
  fields: Readonly<Record<string, string>>,
  names: Readonly<Record<string, string>>,
): Record<string, string> {
  const renamed: Record<string, string> = {};
  for (const [key, message] of Object.entries(fields)) renamed[names[key] ?? key] ??= message;
  return renamed;
}
