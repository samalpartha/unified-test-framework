import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROLE_ACTIONS = ['read', 'create', 'update', 'delete'] as const;
export type RoleAction = (typeof ROLE_ACTIONS)[number];

export interface RoleManifest {
  readonly version: 1;
  readonly role: string;
  readonly description: string;
  readonly scopes: readonly string[];
  readonly permissions: Readonly<Record<string, readonly RoleAction[]>>;
  readonly forbiddenResources: readonly string[];
  readonly expectedHttpStatus: {
    readonly allowed: number;
    readonly denied: number;
  };
}

const VALID_ACTIONS = new Set<string>(ROLE_ACTIONS);

/** Strictly validates a declarative role permission manifest (fails closed on malformed input). */
export function validateRoleManifest(raw: unknown): RoleManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Role manifest must be a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) throw new Error('Role manifest version must be 1');
  if (typeof obj.role !== 'string' || !/^[a-z][a-z0-9_-]{1,31}$/.test(obj.role)) {
    throw new Error('Invalid role identifier');
  }
  if (typeof obj.description !== 'string' || !obj.description.trim()) {
    throw new Error(`Role "${obj.role}" requires a non-empty description`);
  }
  if (!Array.isArray(obj.scopes) || !obj.scopes.length || obj.scopes.some((s) => typeof s !== 'string' || !s.trim())) {
    throw new Error(`Role "${obj.role}" requires at least one valid scope`);
  }
  if (!obj.permissions || typeof obj.permissions !== 'object' || Array.isArray(obj.permissions)) {
    throw new Error(`Role "${obj.role}" requires a permissions object`);
  }
  const permissions = obj.permissions as Record<string, unknown>;
  for (const [resource, actions] of Object.entries(permissions)) {
    if (!resource.trim() || !Array.isArray(actions)) {
      throw new Error(`Role "${obj.role}" has invalid permissions for resource "${resource}"`);
    }
    if (actions.some((a) => typeof a !== 'string' || !VALID_ACTIONS.has(a))) {
      throw new Error(`Role "${obj.role}" has unsupported action on resource "${resource}"`);
    }
  }
  if (
    !Array.isArray(obj.forbiddenResources) ||
    obj.forbiddenResources.some((r) => typeof r !== 'string' || !r.trim())
  ) {
    throw new Error(`Role "${obj.role}" forbiddenResources must be an array of strings`);
  }
  const overlap = obj.forbiddenResources.filter((r) => (permissions[r as string] as string[] | undefined)?.length);
  if (overlap.length) {
    throw new Error(`Role "${obj.role}" cannot grant and forbid the same resource(s): ${overlap.join(', ')}`);
  }
  const status = obj.expectedHttpStatus as Record<string, unknown> | undefined;
  if (
    !status ||
    !Number.isInteger(status.allowed) ||
    !Number.isInteger(status.denied) ||
    (status.allowed as number) < 200 ||
    (status.allowed as number) >= 300 ||
    (status.denied as number) < 400 ||
    (status.denied as number) >= 500
  ) {
    throw new Error(`Role "${obj.role}" has invalid expectedHttpStatus bounds`);
  }
  return obj as unknown as RoleManifest;
}

export function loadRoleManifest(roleName: string, dir = resolve('specs/roles')): RoleManifest {
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(roleName)) {
    throw new Error(`Invalid role filename "${roleName}"`);
  }
  const parsed: unknown = JSON.parse(readFileSync(join(dir, `${roleName}.json`), 'utf8'));
  const manifest = validateRoleManifest(parsed);
  if (manifest.role !== roleName) {
    throw new Error(`Role manifest mismatch: file "${roleName}.json" declares role "${manifest.role}"`);
  }
  return manifest;
}

export function loadAllRoleManifests(dir = resolve('specs/roles')): RoleManifest[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (!files.length) throw new Error(`No role manifests found in ${dir}`);
  const manifests = files.map((file) => loadRoleManifest(file.replace(/\.json$/, ''), dir));
  const seen = new Set<string>();
  for (const m of manifests) {
    if (seen.has(m.role)) throw new Error(`Duplicate role manifest "${m.role}"`);
    seen.add(m.role);
  }
  return manifests;
}

/** Pure authorization oracle: fails closed on unknown or explicitly forbidden resources. */
export function isAllowed(manifest: RoleManifest, resource: string, action: RoleAction): boolean {
  if (manifest.forbiddenResources.includes(resource)) return false;
  const granted = manifest.permissions[resource];
  return Array.isArray(granted) && granted.includes(action);
}

export function expectedAuthorizationStatus(
  manifest: RoleManifest,
  resource: string,
  action: RoleAction,
): number {
  return isAllowed(manifest, resource, action)
    ? manifest.expectedHttpStatus.allowed
    : manifest.expectedHttpStatus.denied;
}
