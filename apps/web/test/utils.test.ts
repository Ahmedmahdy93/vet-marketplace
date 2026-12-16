import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cn, TYPE_STYLES } from '../src/lib/utils';

describe('cn', () => {
  it('keeps a type style next to a text colour', () => {
    expect(cn('text-body-sm text-muted-foreground')).toBe('text-body-sm text-muted-foreground');
    expect(cn('text-label', 'text-primary')).toBe('text-label text-primary');
    expect(cn('text-caption text-destructive', undefined)).toBe('text-caption text-destructive');
  });

  it('lets the last type style or colour win', () => {
    expect(cn('text-body', 'text-caption')).toBe('text-caption');
    expect(cn('text-sm', 'text-body-sm')).toBe('text-body-sm');
    expect(cn('text-h2 text-foreground', 'text-muted-foreground')).toBe(
      'text-h2 text-muted-foreground',
    );
  });

  it('knows every type style of the design tokens', () => {
    const typography = JSON.parse(
      readFileSync(
        new URL('../../../packages/design-tokens/tokens/typography.json', import.meta.url),
        'utf8',
      ),
    ) as { text: Record<string, unknown> };
    const styles = Object.keys(typography.text).filter((key) => !key.startsWith('$'));
    expect([...TYPE_STYLES].sort()).toEqual(styles.sort());
  });
});
