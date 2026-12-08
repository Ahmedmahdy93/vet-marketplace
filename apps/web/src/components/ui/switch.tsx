import { Switch as SwitchPrimitive } from '@base-ui/react/switch';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type SwitchProps = Omit<ComponentProps<typeof SwitchPrimitive.Root>, 'className' | 'children'> & {
  className?: string | undefined;
};

/** A 48 × 28 toggle. The thumb moves towards the reading end when on, so it reads right in RTL too. */
function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'relative inline-block h-7 w-12 shrink-0 rounded-full bg-input outline-none',
        'transition-colors duration-(--duration-fast) ease-standard',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'absolute top-0.5 start-0.5 size-6 rounded-full bg-background shadow-sm',
          'transition-[inset-inline-start] duration-(--duration-fast) ease-standard',
          'data-checked:start-[calc(100%_-_1.625rem)]',
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch, type SwitchProps };
