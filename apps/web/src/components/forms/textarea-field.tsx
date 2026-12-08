import { type ComponentProps, useId } from 'react';
import { Textarea } from '@/components/ui/textarea';

interface TextareaFieldProps extends Omit<
  ComponentProps<typeof Textarea>,
  'name' | 'className' | 'id'
> {
  name: string;
  label: string;
  /** The API's message for this field from the last submit, in the page's language. */
  error?: string | undefined;
  description?: string | undefined;
  className?: string | undefined;
}

/** A labelled textarea with the API's error under it; the TextField's sibling for long text. */
export function TextareaField({
  name,
  label,
  error,
  description,
  className,
  ...textarea
}: TextareaFieldProps) {
  const id = useId();
  const describedBy = [
    description !== undefined ? `${id}-description` : undefined,
    error !== undefined ? `${id}-error` : undefined,
  ].filter((value) => value !== undefined);
  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <label htmlFor={id} className="text-label text-foreground">
        {label}
      </label>
      <Textarea
        id={id}
        name={name}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(' ')}
        {...textarea}
      />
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
