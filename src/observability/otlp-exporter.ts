import { createHash } from 'node:crypto';
import { redactFreeText } from '../security/redactor.ts';

export interface ExecutionSpanInput {
  readonly id: string;
  readonly project: string;
  readonly title: string;
  readonly outcome: string;
  readonly tags?: readonly string[];
  readonly attempts: readonly { readonly retry: number; readonly status: string; readonly durationMs?: number; readonly error?: string }[];
}

export interface OtlpAttribute {
  readonly key: string;
  readonly value: { readonly stringValue?: string; readonly intValue?: string; readonly boolValue?: boolean };
}

export interface OtlpSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly kind: number;
  readonly startTimeUnixNano: string;
  readonly endTimeUnixNano: string;
  readonly attributes: readonly OtlpAttribute[];
  readonly status: { readonly code: 1 | 2; readonly message?: string };
}

export interface OtlpExportTraceServiceRequest {
  readonly resourceSpans: readonly [
    {
      readonly resource: { readonly attributes: readonly OtlpAttribute[] };
      readonly scopeSpans: readonly [
        {
          readonly scope: { readonly name: string; readonly version: string };
          readonly spans: readonly OtlpSpan[];
        },
      ];
    },
  ];
}

function deterministicHex(seed: string, length: number): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, length);
}

/**
 * Converts Playwright execution manifests into standard OpenTelemetry OTLP/JSON v1
 * (`ExportTraceServiceRequest`) with PII-redacted error messages, ready for Jaeger or Grafana Tempo.
 */
export function buildOtlpTracePayload(
  execution: { readonly status: string; readonly tests: readonly ExecutionSpanInput[] },
  options: { serviceName?: string; scopeVersion?: string; baseTimeMs?: number } = {},
): OtlpExportTraceServiceRequest {
  const serviceName = options.serviceName ?? 'unified-test-framework';
  const scopeVersion = options.scopeVersion ?? '2.0.0';
  const baseMs = options.baseTimeMs ?? Date.now();

  const rootTraceId = deterministicHex(`trace:${serviceName}:${execution.tests.length}:${baseMs}`, 32);
  const rootSpanId = deterministicHex(`root:${rootTraceId}`, 16);
  const spans: OtlpSpan[] = [];

  let cursorNs = BigInt(Math.max(0, Math.floor(baseMs))) * 1_000_000n;
  const startRootNs = cursorNs;

  for (let i = 0; i < execution.tests.length; i++) {
    const t = execution.tests[i];
    const durationMs = t.attempts.reduce((sum, a) => sum + Math.max(0, a.durationMs ?? 0), 0);
    const startNs = cursorNs;
    const endNs = startNs + BigInt(Math.round(durationMs)) * 1_000_000n;
    cursorNs = endNs + 1_000_000n;

    const failed = t.outcome !== 'expected';
    const lastError = [...t.attempts].reverse().find((a) => a.error)?.error;
    const safeError = lastError ? redactFreeText(lastError).slice(0, 300) : undefined;

    const attrs: OtlpAttribute[] = [
      { key: 'test.project', value: { stringValue: t.project } },
      { key: 'test.outcome', value: { stringValue: t.outcome } },
      { key: 'test.attempts', value: { intValue: String(t.attempts.length) } },
    ];
    if (t.tags?.length) {
      attrs.push({ key: 'test.tags', value: { stringValue: t.tags.join(' ') } });
    }
    if (safeError) {
      attrs.push({ key: 'error.message', value: { stringValue: safeError } });
    }

    spans.push({
      traceId: rootTraceId,
      spanId: deterministicHex(`span:${rootTraceId}:${i}:${t.id}`, 16),
      parentSpanId: rootSpanId,
      name: `[${t.project}] ${t.title}`,
      kind: 1, // SPAN_KIND_INTERNAL
      startTimeUnixNano: startNs.toString(),
      endTimeUnixNano: endNs.toString(),
      attributes: attrs,
      status: failed ? { code: 2, message: safeError ?? t.outcome } : { code: 1 },
    });
  }

  const rootSpan: OtlpSpan = {
    traceId: rootTraceId,
    spanId: rootSpanId,
    name: 'utf.test.run',
    kind: 1,
    startTimeUnixNano: startRootNs.toString(),
    endTimeUnixNano: cursorNs.toString(),
    attributes: [
      { key: 'test.suite.status', value: { stringValue: execution.status } },
      { key: 'test.suite.count', value: { intValue: String(execution.tests.length) } },
    ],
    status: execution.status === 'passed' ? { code: 1 } : { code: 2, message: execution.status },
  };

  return {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: serviceName } },
            { key: 'service.version', value: { stringValue: scopeVersion } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'utf.otlp.exporter', version: scopeVersion },
            spans: [rootSpan, ...spans],
          },
        ],
      },
    ],
  };
}
