export interface PiiFinding {
  readonly type: 'jwt' | 'bearer' | 'ssn' | 'email' | 'card' | 'phone';
  readonly count: number;
}

export interface PiiAuditResult {
  readonly clean: boolean;
  readonly findings: readonly PiiFinding[];
}

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\bBearer\s+(?!\[REDACTED:)[A-Za-z0-9._~+/=-]{8,}/gi;
const SSN_RE = /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const CARD_CANDIDATE_RE = /\b(?:\d[ -]?){13,19}\b/g;
const PHONE_RE = /(?<!\d)(?:\+?1[-.\s])?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}(?!\d)/g;

const SENSITIVE_KEYS = new Set([
  'authorization',
  'password',
  'secret',
  'token',
  'accesskey',
  'apikey',
  'ssn',
  'patientid',
  'memberid',
  'creditcard',
  'cardnumber',
]);

/** Luhn checksum validator to distinguish payment-card numbers from arbitrary numeric IDs. */
export function passesLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** Redacts unstructured PII and credential patterns from free-text logs, traces, and error messages. */
export function redactFreeText(input: string): string {
  if (typeof input !== 'string' || !input) return '';
  let out = input;
  out = out.replace(JWT_RE, '[REDACTED:JWT]');
  out = out.replace(BEARER_RE, 'Bearer [REDACTED:TOKEN]');
  out = out.replace(SSN_RE, '[REDACTED:SSN]');
  out = out.replace(EMAIL_RE, '[REDACTED:EMAIL]');
  out = out.replace(CARD_CANDIDATE_RE, (match) => {
    const digits = match.replace(/[\s-]/g, '');
    return passesLuhn(digits) ? '[REDACTED:CARD]' : match;
  });
  out = out.replace(PHONE_RE, '[REDACTED:PHONE]');
  return out;
}

/** Recursively redacts both sensitive object keys and free-text string values without mutating input. */
export function redactStructuredValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactFreeText(value);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactStructuredValue(item, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase().replace(/[_-]/g, ''))) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactStructuredValue(val, seen);
    }
  }
  return out;
}

/** Fail-closed privacy oracle verifying zero raw PII or credential tokens leaked into text evidence. */
export function auditPiiLeakage(text: string): PiiAuditResult {
  const findings: PiiFinding[] = [];
  const countMatches = (re: RegExp): number => {
    re.lastIndex = 0;
    return (text.match(re) ?? []).length;
  };

  const jwts = countMatches(JWT_RE);
  if (jwts) findings.push({ type: 'jwt', count: jwts });

  // Strip already-counted JWTs so Bearer check only counts remaining non-JWT bearer tokens.
  const withoutJwt = text.replace(JWT_RE, '');
  const bearers = countMatches(BEARER_RE);
  const nonJwtBearers = withoutJwt.match(BEARER_RE)?.length ?? 0;
  if (nonJwtBearers > 0 && bearers > 0) findings.push({ type: 'bearer', count: nonJwtBearers });

  const ssns = countMatches(SSN_RE);
  if (ssns) findings.push({ type: 'ssn', count: ssns });

  const emails = countMatches(EMAIL_RE);
  if (emails) findings.push({ type: 'email', count: emails });

  CARD_CANDIDATE_RE.lastIndex = 0;
  const cards = (text.match(CARD_CANDIDATE_RE) ?? []).filter((m) => passesLuhn(m.replace(/[\s-]/g, ''))).length;
  if (cards) findings.push({ type: 'card', count: cards });

  const phones = countMatches(PHONE_RE);
  if (phones) findings.push({ type: 'phone', count: phones });

  return { clean: findings.length === 0, findings };
}
