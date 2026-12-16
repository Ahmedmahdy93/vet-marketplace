import { type ComponentProps, type ReactNode, useId } from 'react';
import { NativeSelect } from '@/components/ui/native-select';

interface SelectFieldProps extends Omit<
  ComponentProps<typeof NativeSelect>,
  'name' | 'className' | 'id'
> {
  name: string;
  label: string;
  /** The API's message for this field from the last submit, in the page's language. */
  error?: string | undefined;
  description?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}

/** A labelled native select with the API's error under it. */
export function SelectField({
  name,
  label,
  error,
  description,
  className,
  children,
  ...select
}: SelectFieldProps) {
  const id = useId();
  // React applies a select's `defaultValue` only when it mounts, and a form action resets the
  // form's uncontrolled fields when it ends: after a failed submit the select would show its
  // first option again while the inputs keep what was typed. A new `defaultValue` (the values
  // the action answered) mounts the select again with it.
  const { defaultValue } = select;
  const mountKey =
    typeof defaultValue === 'string' || typeof defaultValue === 'number'
      ? defaultValue
      : defaultValue?.join(',');
  const describedBy = [
    description !== undefined ? `${id}-description` : undefined,
    error !== undefined ? `${id}-error` : undefined,
  ].filter((value) => value !== undefined);
  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <label htmlFor={id} className="text-label text-foreground">
        {label}
      </label>
      <NativeSelect
        key={mountKey}
        id={id}
        name={name}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(' ')}
        {...select}
      >
        {children}
      </NativeSelect>
      {description !== undefined && (
        <p id={`${id}-description`} className="text-caption text-muted-foreground">
          {description}
        </p>
      )}
      {error !== undefined && (
        <p id={`${id}-error`} className="text-caption text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
