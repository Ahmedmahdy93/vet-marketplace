import { Input as InputPrimitive } from '@base-ui/react/input';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type InputProps = Omit<ComponentProps<typeof InputPrimitive>, 'className'> & {
  className?: string | undefined;
};

/** 44 px tall like the buttons; takes its invalid state from the surrounding Field. */
function Input({ className, ...props }: InputProps) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        'flex h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-body text-foreground',
        'transition-colors duration-(--duration-fast) ease-standard outline-none placeholder:text-muted-foreground',
        'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
        'data-invalid:border-destructive data-invalid:focus-visible:ring-destructive/30',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { Input, type InputProps };
