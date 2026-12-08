import type { ComponentProps } from 'react';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, 'name' | 'className'> {
  name: string;
  label: string;
  /** The API's message for this field from the last submit, in the page's language. */
  error?: string | undefined;
  description?: string | undefined;
  className?: string | undefined;
}

/**
 * A labelled input with the API's error under it. The browser's own validation (`required`,
 * `minLength`, `type`) blocks obviously incomplete submits; everything else the API decides.
 */
export function TextField({
  name,
  label,
  error,
  description,
  className,
  ...input
}: TextFieldProps) {
  return (
    <Field invalid={error !== undefined} validationMode="onSubmit" className={className}>
      <FieldLabel>{label}</FieldLabel>
      <Input name={name} {...input} />
      {description !== undefined && <FieldDescription>{description}</FieldDescription>}
      {error !== undefined && <FieldError match>{error}</FieldError>}
    </Field>
  );
}
