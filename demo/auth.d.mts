export interface SyntheticTokenClaims {
  sub: string;
  role: string;
  scopes: string[];
  exp: number;
}

export function issueSyntheticToken(
  claims: { sub?: string; role: string; scopes: string[]; exp?: number },
  secret?: string,
): string;

export function verifySyntheticToken(
  token: unknown,
  options?: { nowSec?: number; secret?: string },
): { ok: true; claims: SyntheticTokenClaims } | { ok: false; reason: string };
