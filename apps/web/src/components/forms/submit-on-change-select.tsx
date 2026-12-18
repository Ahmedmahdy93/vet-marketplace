'use client';

import type { ComponentProps } from 'react';
import { NativeSelect } from '@/components/ui/native-select';

/**
 * A select that sends its form as soon as a choice is made, for a GET form whose choice changes
 * what the rest of the page offers: the page never shows one choice while another stands. The
 * form keeps a plain submit button for browsers without scripts.
 */
export function SubmitOnChangeSelect(props: ComponentProps<'select'>) {
  return (
    <NativeSelect
      {...props}
      onChange={(event) => {
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
