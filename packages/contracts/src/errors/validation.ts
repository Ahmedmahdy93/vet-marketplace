/**
 * Field-level reasons inside a 422 `common.validation_failed` response. They appear only in
 * `errors[].code`, never as a problem's own code, so they carry no status.
 */
export const validationIssues = {
  required: {},
  invalid_type: { expected: 'string' },
  too_small: { minimum: 0 },
  too_big: { maximum: 0 },
  invalid_format: { format: 'email' },
  invalid_value: {},
  unrecognized_key: { key: '' },
  /** A message template names a value the message does not carry. */
  unknown_parameter: { name: '' },
  invalid: {},
} as const;

export type ValidationIssueReason = keyof typeof validationIssues;
export type ValidationIssueCode = `validation.${ValidationIssueReason}`;

export function isValidationIssueCode(value: string): value is ValidationIssueCode {
  return (
    value.startsWith('validation.') &&
    Object.hasOwn(validationIssues, value.slice('validation.'.length))
  );
}
