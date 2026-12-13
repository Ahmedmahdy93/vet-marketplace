/** A record flattened to one level, as the audit log stores before and after (see audit.ts). */
export type Flat = Record<string, string | number | null>;

export interface FlatDiff {
  readonly changedFields: string[];
  readonly before: Flat;
  readonly after: Flat;
}

/** The keys whose value differs between two flat states, with their old and new values. */
export function diffFlat(before: Flat, after: Flat): FlatDiff {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const diff: FlatDiff = { changedFields: [], before: {}, after: {} };
  for (const key of keys) {
    const was = before[key] ?? null;
    const is = after[key] ?? null;
    if (was === is) continue;
    diff.changedFields.push(key);
    diff.before[key] = was;
    diff.after[key] = is;
  }
  return diff;
}
