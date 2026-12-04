/** Pure (native-free) encoding rules for AppGroupStorage. */

/**
 * Objects and arrays are stored as JSON text, so only text that looks like a
 * JSON object/array is parsed back. Plain strings such as "123" or "true" stay
 * strings; numbers and booleans come back typed from the native store.
 */
export function decodeStoredValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const first = value.trimStart()[0];
  if (first !== '{' && first !== '[') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export interface SplitEntries {
  strings: Record<string, string>;
  numbers: Record<string, number>;
  bools: Record<string, boolean>;
  removed: string[];
}

function addEntry(split: SplitEntries, key: string, value: unknown): void {
  switch (typeof value) {
    case 'number':
      split.numbers[key] = value;
      return;
    case 'boolean':
      split.bools[key] = value;
      return;
    case 'string':
      split.strings[key] = value;
      return;
    default:
      split.strings[key] = JSON.stringify(value);
  }
}

export function splitEntries(data: Record<string, unknown>): SplitEntries {
  const split: SplitEntries = {
    strings: {},
    numbers: {},
    bools: {},
    removed: [],
  };
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      split.removed.push(key);
    } else {
      addEntry(split, key, value);
    }
  }
  return split;
}
