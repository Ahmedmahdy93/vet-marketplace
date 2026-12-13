/**
 * How a module declares its error codes (see "Error handling" in the architecture doc).
 *
 * Each module lists its codes in one file, `errors/<module>.ts`, as `<reason>: def(status)`.
 * The code's full name is `<module>.<reason>`; `params` are the typed values a message may
 * mention, such as `{ available: 12 }`. They are logged too, so never personal data.
 * Codes are never renamed or reused once released.
 */

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 503;

/** Values a message may interpolate; also what the API sends back in `params`. */
export type ErrorParamValue = string | number | boolean;
export type ErrorParams = Record<string, ErrorParamValue>;
/** The params type of an error whose message needs no values. */
export type NoParams = Record<string, never>;

export interface ErrorDefinition<P extends ErrorParams = NoParams> {
  readonly status: HttpErrorStatus;
  /** Never set at run time: it only carries the params type. */
  readonly params?: P;
}

/** Declares one error. Give the params type when the message needs values: `def<{ available: number }>(422)`. */
export function def<P extends ErrorParams = NoParams>(status: HttpErrorStatus): ErrorDefinition<P> {
  return { status };
}

export type Catalog = Readonly<Record<string, ErrorDefinition<ErrorParams>>>;

/** `<module>.<reason>` for every reason in a catalog. */
export type CodesOf<Module extends string, C extends Catalog> = `${Module}.${keyof C & string}`;

/** The params type of one code inside a catalog. */
export type ParamsOf<C extends Catalog, Reason extends keyof C> =
  C[Reason] extends ErrorDefinition<infer P> ? P : never;
