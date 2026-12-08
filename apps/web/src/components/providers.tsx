'use client';

import { DirectionProvider } from '@base-ui/react/direction-provider';
import type { ReactNode } from 'react';
import type { Direction } from '@/i18n/routing';

/** Client-side context for the whole app: Base UI reads the text direction from here. */
export function Providers({ direction, children }: { direction: Direction; children: ReactNode }) {
  return <DirectionProvider direction={direction}>{children}</DirectionProvider>;
}
