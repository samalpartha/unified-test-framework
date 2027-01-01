import type { APIRequestContext } from '@playwright/test';

export const DEFAULT_FORBIDDEN_HEADERS = [
  'x-powered-by',
  'x-aspnet-version',
  'x-aspnetmvc-version',
  'server',
] as const;

export interface HeaderHygieneOptions {
  required?: Record<string, string | RegExp>;
  forbidden?: readonly string[];
}

export interface HeaderHygieneResult {
  passed: boolean;
  missing: string[];
  mismatched: string[];
  leaked: string[];
}

/** Validates both presence of required security headers and absence of technology-leaking headers. */
export function evaluateHeaderHygiene(
  headers: Record<string, string>,
  options: HeaderHygieneOptions = {},
): HeaderHygieneResult {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) normalized[k.toLowerCase()] = v;

  const missing: string[] = [];
  const mismatched: string[] = [];
  const leaked: string[] = [];

  if (options.required) {
    for (const [rawName, matcher] of Object.entries(options.required)) {
      const name = rawName.toLowerCase();
      const value = normalized[name];
      if (value === undefined) {
        missing.push(name);
      } else if (typeof matcher === 'string' ? !value.includes(matcher) : !matcher.test(value)) {
        mismatched.push(`${name}: "${value}" does not match ${String(matcher)}`);
      }
    }
  }

  for (const rawName of options.forbidden ?? DEFAULT_FORBIDDEN_HEADERS) {
    const name = rawName.toLowerCase();
    if (normalized[name] !== undefined && normalized[name].trim() !== '') {
      leaked.push(`${name}: ${normalized[name]}`);
    }
  }

  return {
    passed: missing.length === 0 && mismatched.length === 0 && leaked.length === 0,
    missing,
    mismatched,
    leaked,
  };
}

export interface RedirectHop {
  url: string;
  status: number;
  location: string | null;
}

export interface RedirectChainReport {
  hops: RedirectHop[];
  finalUrl: string;
  finalStatus: number;
  loopDetected: boolean;
  exceededMaxHops: boolean;
}

/** Manually walks HTTP redirects with `maxRedirects: 0` to expose loops, excess hops, and downgrade transitions. */
export async function inspectRedirectChain(
  request: APIRequestContext,
  startUrl: string,
  options: { maxHops?: number; headers?: Record<string, string> } = {},
): Promise<RedirectChainReport> {
  const maxHops = options.maxHops ?? 5;
  const hops: RedirectHop[] = [];
  const visited = new Set<string>();
  let currentUrl = startUrl;
  let finalStatus = 0;
  let loopDetected = false;
  let exceededMaxHops = false;

  for (let hop = 0; hop <= maxHops; hop++) {
    if (visited.has(currentUrl)) {
      loopDetected = true;
      break;
    }
    visited.add(currentUrl);
    const response = await request.get(currentUrl, { headers: options.headers, maxRedirects: 0 });
    finalStatus = response.status();
    const location = response.headers()['location'] ?? null;
    hops.push({ url: currentUrl, status: finalStatus, location });

    if (finalStatus >= 300 && finalStatus < 400 && location) {
      if (hop === maxHops) {
        exceededMaxHops = true;
        break;
      }
      currentUrl = new URL(location, currentUrl).href;
    } else {
      break;
    }
  }

  return { hops, finalUrl: currentUrl, finalStatus, loopDetected, exceededMaxHops };
}

export interface LinkAuditEntry {
  url: string;
  status: number;
  ok: boolean;
  rateLimited: boolean;
}

export interface LinkAuditReport {
  total: number;
  okCount: number;
  broken: LinkAuditEntry[];
  rateLimited: LinkAuditEntry[];
  entries: LinkAuditEntry[];
}

/**
 * Checks a deduplicated list of URLs with bounded concurrency.
 * Separates HTTP 429 rate-limit responses from genuine 4xx/5xx broken links.
 */
export async function auditLinks(
  request: APIRequestContext,
  urls: readonly string[],
  options: { concurrency?: number; allowedStatuses?: readonly number[]; headers?: Record<string, string> } = {},
): Promise<LinkAuditReport> {
  const unique = [...new Set(urls)];
  const allowed = new Set(options.allowedStatuses ?? [200, 204, 301, 302, 304]);
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, Math.max(1, unique.length)));
  const entries = new Array<LinkAuditEntry>(unique.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < unique.length) {
      const index = cursor++;
      const url = unique[index];
      let response = await request.head(url, { headers: options.headers, maxRedirects: 3 });
      if (response.status() === 405 || response.status() === 501 || response.status() === 404) {
        response = await request.get(url, { headers: options.headers, maxRedirects: 3 });
      }
      const status = response.status();
      const rateLimited = status === 429;
      entries[index] = {
        url,
        status,
        ok: allowed.has(status),
        rateLimited,
      };
    }
  }

  if (unique.length) {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  const rateLimited = entries.filter((e) => e.rateLimited);
  const broken = entries.filter((e) => !e.ok && !e.rateLimited);
  return {
    total: entries.length,
    okCount: entries.filter((e) => e.ok).length,
    broken,
    rateLimited,
    entries,
  };
}
