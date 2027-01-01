import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv';

export interface OpenApiDocument {
  readonly openapi: string;
  readonly info: { readonly title: string; readonly version: string };
  readonly paths: Record<string, Record<string, OpenApiOperation>>;
  readonly components?: { readonly schemas?: Record<string, Record<string, unknown>> };
}

export interface OpenApiOperation {
  readonly operationId?: string;
  readonly responses: Record<
    string,
    {
      readonly description?: string;
      readonly content?: Record<string, { readonly schema?: Record<string, unknown> }>;
    }
  >;
}

export interface OpenApiResponseInput {
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly contentType?: string;
  readonly body: unknown;
}

export interface OpenApiValidationResult {
  readonly valid: boolean;
  readonly matchedTemplate: string | null;
  readonly operationId: string | null;
  readonly errors: string[];
}

function templateToRegex(template: string): RegExp {
  const escaped = template
    .split('/')
    .map((segment) => {
      if (/^\{[^/]+\}$/.test(segment)) return '[^/]+';
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return new RegExp(`^${escaped}$`);
}

function resolveRefs(
  node: unknown,
  doc: OpenApiDocument,
  visited = new Set<string>(),
): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((item) => resolveRefs(item, doc, visited));

  const record = node as Record<string, unknown>;
  if (typeof record.$ref === 'string') {
    const ref = record.$ref;
    if (!ref.startsWith('#/components/schemas/')) {
      throw new Error(`Unsupported OpenAPI $ref "${ref}"`);
    }
    if (visited.has(ref)) {
      throw new Error(`Circular OpenAPI $ref detected: ${ref}`);
    }
    const name = ref.slice('#/components/schemas/'.length);
    const target = doc.components?.schemas?.[name];
    if (!target) throw new Error(`Missing OpenAPI schema component "${name}"`);
    const nextVisited = new Set(visited);
    nextVisited.add(ref);
    return resolveRefs(target, doc, nextVisited);
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = resolveRefs(v, doc, visited);
  }
  return out;
}

/** Loads an OpenAPI JSON document from disk with basic structural checks. */
export function loadOpenApiSpec(filePath = resolve('contracts/task-lab.openapi.json')): OpenApiDocument {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as OpenApiDocument;
  if (!parsed || typeof parsed !== 'object' || !parsed.openapi?.startsWith('3.') || !parsed.paths) {
    throw new Error(`Invalid OpenAPI 3.x document at ${filePath}`);
  }
  return parsed;
}

/**
 * Compiles an OpenAPI 3.x contract validator backed by Ajv.
 * Detects undocumented paths, undeclared methods/status codes, content-type mismatches, and schema drift.
 */
export function createOpenApiValidator(doc: OpenApiDocument) {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const routes = Object.entries(doc.paths).map(([template, methods]) => ({
    template,
    exact: !template.includes('{'),
    regex: templateToRegex(template),
    methods,
  }));
  // Prefer exact path matches before parameterized templates.
  routes.sort((a, b) => Number(b.exact) - Number(a.exact) || b.template.length - a.template.length);

  const compiledCache = new Map<string, ReturnType<Ajv['compile']>>();

  function matchRoute(method: string, rawPath: string): { template: string; operation: OpenApiOperation } | null {
    const cleanPath = rawPath.split('?')[0];
    const lowerMethod = method.toLowerCase();
    for (const route of routes) {
      if (route.regex.test(cleanPath) && Object.hasOwn(route.methods, lowerMethod)) {
        return { template: route.template, operation: route.methods[lowerMethod] };
      }
    }
    return null;
  }

  function validateResponse(input: OpenApiResponseInput): OpenApiValidationResult {
    const errors: string[] = [];
    const matched = matchRoute(input.method, input.path);
    if (!matched) {
      return {
        valid: false,
        matchedTemplate: null,
        operationId: null,
        errors: [`Undocumented operation: ${input.method.toUpperCase()} ${input.path}`],
      };
    }

    const { template, operation } = matched;
    const statusKey = String(input.status);
    const responseSpec = operation.responses[statusKey] ?? operation.responses.default;
    if (!responseSpec) {
      errors.push(`Undeclared HTTP status ${statusKey} for ${input.method.toUpperCase()} ${template}`);
      return { valid: false, matchedTemplate: template, operationId: operation.operationId ?? null, errors };
    }

    const mediaSpec = responseSpec.content?.['application/json'];
    if (mediaSpec) {
      if (input.contentType && !/^application\/json(?:\s*;|$)/i.test(input.contentType)) {
        errors.push(`Expected application/json Content-Type, received "${input.contentType}"`);
      }
      if (mediaSpec.schema) {
        const cacheKey = `${input.method.toLowerCase()} ${template} ${statusKey}`;
        let validate = compiledCache.get(cacheKey);
        if (!validate) {
          const dereferenced = resolveRefs(mediaSpec.schema, doc) as Record<string, unknown>;
          validate = ajv.compile(dereferenced);
          compiledCache.set(cacheKey, validate);
        }
        if (!validate(input.body)) {
          for (const err of validate.errors ?? []) {
            errors.push(`schema ${err.instancePath || '/'}: ${err.message ?? 'invalid'}`);
          }
        }
      }
    }

    return {
      valid: errors.length === 0,
      matchedTemplate: template,
      operationId: operation.operationId ?? null,
      errors,
    };
  }

  return {
    specVersion: doc.openapi,
    operationCount: routes.reduce((n, r) => n + Object.keys(r.methods).length, 0),
    matchRoute,
    validateResponse,
  };
}
