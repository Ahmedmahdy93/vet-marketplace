import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { renderTheme } from '../build.js';

const css = await renderTheme();
const block = (selector: string): string => {
  const match = new RegExp(`${selector.replace(/[.@]/g, '\\$&')} \\{\\n([\\s\\S]*?)\\n\\}`).exec(
    css,
  );
  if (!match?.[1]) throw new Error(`No ${selector} block in the generated CSS`);
  return match[1];
};
const root = block(':root');
const dark = block('.dark');
const theme = block('@theme inline');

async function tokenNames(file: string): Promise<string[]> {
  const parsed = JSON.parse(
    await readFile(new URL(`../tokens/${file}`, import.meta.url), 'utf8'),
  ) as {
    color: Record<string, unknown>;
    elevation: Record<string, unknown>;
  };
  const names = (group: Record<string, unknown>) =>
    Object.keys(group).filter((key) => !key.startsWith('$'));
  return [...names(parsed.color), ...names(parsed.elevation).map((key) => `elevation-${key}`)];
}

describe('the generated theme', () => {
  it('maps every role to the palette by reference, in both themes', () => {
    expect(root).toContain('--teal-700: #007766;');
    expect(root).toContain('--primary: var(--teal-700);');
    expect(root).toContain('--card: #ffffff;');
    expect(dark).toContain('--primary: var(--teal-400);');
    expect(dark).toContain('--card: var(--neutral-900);');
    expect(dark).not.toContain('--teal-700:');
  });

  it('overrides in the dark theme only what the light theme defines', async () => {
    const light = await tokenNames('themes/light.json');
    const overridden = await tokenNames('themes/dark.json');
    expect(overridden.filter((name) => !light.includes(name))).toEqual([]);
    for (const name of overridden) expect(dark).toContain(`--${name}:`);
  });

  it('exposes every role and palette step to Tailwind as a color', async () => {
    for (const name of await tokenNames('themes/light.json')) {
      if (name.startsWith('elevation-')) continue;
      expect(theme).toContain(`--color-${name}: var(--${name});`);
    }
    expect(theme).toContain('--color-neutral-950: var(--neutral-950);');
  });

  it('derives the radius scale and the shadows from one base each', () => {
    expect(root).toContain('--radius: 0.625rem;');
    expect(theme).toContain('--radius-sm: calc(var(--radius) * 0.6);');
    expect(theme).toContain('--radius-lg: var(--radius);');
    expect(root).toContain(
      '--elevation-md: 0 4px 12px rgba(12, 19, 18, 0.08), 0 1px 3px rgba(12, 19, 18, 0.06);',
    );
    expect(dark).toContain('--elevation-md: 0 4px 12px rgba(0, 0, 0, 0.50);');
    expect(theme).toContain('--shadow-md: var(--elevation-md);');
  });

  it('writes the type styles with their Arabic line heights', () => {
    expect(theme).toContain('--text-h1: 2rem;');
    expect(theme).toContain('--text-h1--line-height: 2.75rem;');
    expect(theme).toContain('--text-h1--font-weight: 700;');
    expect(theme).toContain('--text-price-sm--font-weight: 600;');
    expect(theme).toMatch(/--font-sans: var\(--font-plex-arabic\), "IBM Plex Sans Arabic", /);
    expect(theme).toMatch(/--font-mono: var\(--font-plex-mono\), "IBM Plex Mono", /);
  });

  it('keeps motion, layers and sizes available as variables', () => {
    expect(theme).toContain('--ease-standard: cubic-bezier(0.2, 0, 0, 1);');
    expect(root).toContain('--duration-fast: 120ms;');
    expect(root).toContain('--z-modal: 400;');
    expect(root).toContain('--size-control-h-md: 44px;');
  });
});
