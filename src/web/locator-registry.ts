export interface LocatorAlternative {
  readonly selector: string;
  readonly reason: string;
  readonly preferred?: boolean;
}

export interface LocatorRegistry {
  register(primary: string, alternatives: readonly LocatorAlternative[]): void;
  lookup(primary: string): readonly LocatorAlternative[];
  entries(): Record<string, readonly LocatorAlternative[]>;
}

/**
 * Splits a comma-separated CSS selector list at top-level commas only,
 * ignoring commas inside quotes, attribute brackets, or functional pseudos.
 */
export function splitTopLevelSelector(selector: string): string[] {
  const parts: string[] = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < selector.length) {
        current += selector[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '(') {
      parenDepth++;
      current += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
    } else if (ch === '[') {
      bracketDepth++;
      current += ch;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += ch;
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

export const DEFAULT_LOCATOR_REGISTRY: Record<string, readonly LocatorAlternative[]> = {
  'input[name="title"]': [
    { selector: '#title', reason: 'stable form input id', preferred: true },
    { selector: 'form input[type="text"], form input:not([type])', reason: 'primary form input' },
  ],
  'button[type="submit"]': [
    { selector: 'form button:has-text("Add task")', reason: 'primary submit CTA text', preferred: true },
    { selector: 'form button', reason: 'form submit control' },
  ],
  '#tasks': [
    { selector: 'main ul', reason: 'task list container', preferred: true },
  ],
};

/** Creates a mutable registry preloaded with optional fallback selector mappings. */
export function createLocatorRegistry(
  initial: Record<string, readonly LocatorAlternative[]> = DEFAULT_LOCATOR_REGISTRY,
): LocatorRegistry {
  const map = new Map<string, LocatorAlternative[]>();
  for (const [key, list] of Object.entries(initial)) {
    map.set(key.trim(), [...list]);
  }
  return {
    register(primary, alternatives) {
      const key = primary.trim();
      if (!key || !alternatives.length) {
        throw new Error('LocatorRegistry.register requires a non-empty primary selector and at least one alternative');
      }
      const existing = map.get(key) ?? [];
      const seen = new Set(existing.map((a) => a.selector));
      for (const alt of alternatives) {
        if (!seen.has(alt.selector)) {
          existing.push(alt);
          seen.add(alt.selector);
        }
      }
      map.set(key, existing);
    },
    lookup(primary) {
      return [...(map.get(primary.trim()) ?? [])];
    },
    entries() {
      const out: Record<string, readonly LocatorAlternative[]> = {};
      for (const [k, v] of map.entries()) out[k] = [...v];
      return out;
    },
  };
}
