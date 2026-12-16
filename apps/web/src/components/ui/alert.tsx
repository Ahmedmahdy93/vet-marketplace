import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-body-sm',
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        destructive: 'border-destructive/40 bg-destructive/5 text-destructive',
        success: 'border-success/40 bg-success/5 text-success',
        warning: 'border-warning/40 bg-warning/5 text-warning',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

type AlertProps = ComponentProps<'div'> &
  VariantProps<typeof alertVariants> & {
    /** A lucide icon; decorative, the text carries the meaning. */
    icon?: ReactNode;
  };

function Alert({ className, variant, icon, children, ...props }: AlertProps) {
  return (
    <div
      role="alert"
      data-slot="alert"
      data-variant={variant ?? 'default'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {icon !== undefined && (
        <span aria-hidden="true" className="mt-0.5 shrink-0 [&>svg]:size-5">
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </div>
  );
}

function AlertTitle({ className, ...props }: ComponentProps<'p'>) {
  return <p data-slot="alert-title" className={cn('text-label', className)} {...props} />;
}

function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('text-body-sm [&_a]:underline', className)}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle, alertVariants };
