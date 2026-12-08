import { Field as FieldPrimitive } from '@base-ui/react/field';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type WithClassName<P> = Omit<P, 'className'> & { className?: string | undefined };

/** Label, control, hint and error wired together (ids, aria-describedby, aria-invalid) by Base UI. */
function Field({ className, ...props }: WithClassName<ComponentProps<typeof FieldPrimitive.Root>>) {
  return (
    <FieldPrimitive.Root
      data-slot="field"
      className={cn('flex flex-col gap-1.5', className)}
      {...props}
    />
  );
}

function FieldLabel({
  className,
  ...props
}: WithClassName<ComponentProps<typeof FieldPrimitive.Label>>) {
  return (
    <FieldPrimitive.Label
      data-slot="field-label"
      className={cn('text-label text-foreground', className)}
      {...props}
    />
  );
}

function FieldDescription({
  className,
  ...props
}: WithClassName<ComponentProps<typeof FieldPrimitive.Description>>) {
  return (
    <FieldPrimitive.Description
      data-slot="field-description"
      className={cn('text-caption text-muted-foreground', className)}
      {...props}
    />
  );
}

function FieldError({
  className,
  ...props
}: WithClassName<ComponentProps<typeof FieldPrimitive.Error>>) {
  return (
    <FieldPrimitive.Error
      data-slot="field-error"
      className={cn('text-caption text-destructive', className)}
      {...props}
    />
  );
}

export { Field, FieldDescription, FieldError, FieldLabel };
