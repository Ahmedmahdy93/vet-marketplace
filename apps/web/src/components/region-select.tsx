'use client';

import type { ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';
import { NativeSelect } from '@/components/ui/native-select';

/**
 * The governorate select: submits its form as soon as a choice is made, and waits (disabled)
 * while the choice is saved. A plain submit button covers browsers without scripts.
 */
export function RegionSelect({ disabled, ...props }: ComponentProps<'select'>) {
  const { pending } = useFormStatus();
  return (
    <NativeSelect
      {...props}
      disabled={pending || disabled}
      onChange={(event) => {
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
