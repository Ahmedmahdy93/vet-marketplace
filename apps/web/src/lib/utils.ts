import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The design system's type styles (`text-body-sm`, `text-label` …: `text` in
 * packages/design-tokens/tokens/typography.json). tailwind-merge has to know them as font sizes:
 * otherwise it takes `text-body-sm` for a colour and drops it next to `text-muted-foreground`.
 */
export const TYPE_STYLES = [
  'display',
  'h1',
  'h2',
  'h3',
  'title',
  'body-lg',
  'body',
  'body-sm',
  'label',
  'button',
  'button-sm',
  'caption',
  'code',
  'price-lg',
  'price',
  'price-sm',
  'kpi',
] as const;

const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: [...TYPE_STYLES] }] } },
});

/** Joins class names and lets the last Tailwind utility of a kind win. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
