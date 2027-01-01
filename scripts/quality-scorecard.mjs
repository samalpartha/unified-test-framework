import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeResult } from './allure-result.mjs';
import { analyzeFlakeHistory, loadQuarantineManifest } from '../src/quality/flake-tracker.ts';

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return { _corrupt: true };
  }
}

/**
 * Pure release-readiness evaluator aggregating observed evidence across all framework gates.
 * Explicitly distinguishes `passed`, `failed`, and `not-run` — never fabricates passes.
 */
export function buildQualityScorecard(inputs) {
  const gates = [];
  const add = (id, label, status, detail, required = true) => {
    gates.push({ id, label, status, detail, required });
  };

  if (!inputs.execution) {
    add('web-api-execution', 'Web + API Playwright Suite', 'not-run', 'artifacts/execution.json not found', true);
  } else if (inputs.execution._corrupt) {
    add('web-api-execution', 'Web + API Playwright Suite', 'failed', 'Corrupt execution.json', true);
  } else {
    const tests = inputs.execution.tests ?? [];
    const passed = tests.filter((t) => t.outcome === 'expected').length;
    const flaky = tests.filter((t) => t.outcome === 'flaky').length;
    const healed = tests.filter((t) => (t.annotations ?? []).some((a) => a.type === 'locator-healed')).length;
    const ok = inputs.execution.status === 'passed' && passed === tests.length && flaky === 0 && healed === 0 && tests.length > 0;
    add(
      'web-api-execution',
      'Web + API Playwright Suite',
      ok ? 'passed' : 'failed',
      `${passed}/${tests.length} clean passed · ${flaky} flaky · ${healed} healed`,
      true,
    );
  }

  if (!inputs.automationCoverage) {
    add('automation-coverage', 'Requirement & Technique Coverage Gate', 'not-run', 'artifacts/automation-coverage.json not found', true);
  } else if (inputs.automationCoverage._corrupt) {
    add('automation-coverage', 'Requirement & Technique Coverage Gate', 'failed', 'Corrupt automation-coverage.json', true);
  } else {
    const ac = inputs.automationCoverage;
    const reqPct = ac.requirementCoverage?.pct ?? 0;
    const scenPct = ac.scenarioCoverage?.pct ?? 0;
    add(
      'automation-coverage',
      'Requirement & Technique Coverage Gate',
      ac.gate ? 'passed' : 'failed',
      `scenarios ${scenPct}% · requirements ${reqPct}% · cleanRun=${Boolean(ac.cleanRun)}`,
      true,
    );
  }

  if (!inputs.secretScan) {
    add('secret-scan', 'Repository Secret Scan', 'not-run', 'artifacts/security/secret-scan.json not found', true);
  } else if (inputs.secretScan._corrupt) {
    add('secret-scan', 'Repository Secret Scan', 'failed', 'Corrupt secret-scan.json', true);
  } else {
    add(
      'secret-scan',
      'Repository Secret Scan',
      inputs.secretScan.gate ? 'passed' : 'failed',
      `${inputs.secretScan.scannedFiles ?? 0} files scanned · ${(inputs.secretScan.findings ?? []).length} findings`,
      true,
    );
  }

  if (!inputs.enterprise) {
    add('enterprise-core', 'Enterprise Core Suite', 'not-run', 'artifacts/enterprise/requirement-report.json not found', false);
  } else if (inputs.enterprise._corrupt) {
    add('enterprise-core', 'Enterprise Core Suite', 'failed', 'Corrupt enterprise report', false);
  } else {
    add(
      'enterprise-core',
      'Enterprise Core Suite',
      inputs.enterprise.ok ? 'passed' : 'failed',
      `${inputs.enterprise.passed ?? 0}/${inputs.enterprise.total ?? 0} enterprise cases passed`,
      false,
    );
  }

  if (!inputs.codeCoverage) {
    add('code-coverage', 'Scoped V8 / Chromium Code Coverage', 'not-run', 'artifacts/coverage/quality-gate.json not found', false);
  } else if (inputs.codeCoverage._corrupt) {
    add('code-coverage', 'Scoped V8 / Chromium Code Coverage', 'failed', 'Corrupt coverage quality-gate.json', false);
  } else {
    add(
      'code-coverage',
      'Scoped V8 / Chromium Code Coverage',
      inputs.codeCoverage.gate ? 'passed' : 'failed',
      inputs.codeCoverage.gate ? 'All per-file thresholds met' : 'Coverage threshold or scope failed',
      false,
    );
  }

  if (inputs.flakeAnalysis) {
    const f = inputs.flakeAnalysis;
    add(
      'flake-quarantine',
      'Flake & Quarantine Policy',
      f.gate ? 'passed' : 'failed',
      `flakeRate=${(f.overallFlakeRate * 100).toFixed(2)}% · expiredQuarantines=${f.expiredQuarantines.length}`,
      true,
    );
  } else {
    add('flake-quarantine', 'Flake & Quarantine Policy', 'not-run', 'No execution snapshot available', true);
  }

  const anyFailed = gates.some((g) => g.status === 'failed');
  const requiredMissing = gates.some((g) => g.required && g.status === 'not-run');
  const decision = anyFailed ? 'BLOCKED' : requiredMissing ? 'INCOMPLETE' : 'PASS';

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    decision,
    summary: {
      passed: gates.filter((g) => g.status === 'passed').length,
      failed: gates.filter((g) => g.status === 'failed').length,
      notRun: gates.filter((g) => g.status === 'not-run').length,
      total: gates.length,
    },
    gates,
    slowestTests: inputs.flakeAnalysis?.slowestTests?.slice(0, 5) ?? [],
  };
}

export function formatScorecardMarkdown(scorecard) {
  const icon = { passed: 'PASS', failed: 'FAIL', 'not-run': 'NOT RUN' };
  const lines = [
    `## Unified Quality Scorecard — Decision: **${scorecard.decision}**`,
    '',
    '| Gate | Required | Status | Evidence |',
    '|---|---:|---|---|',
    ...scorecard.gates.map(
      (g) => `| ${g.label} | ${g.required ? 'Yes' : 'Optional'} | ${icon[g.status]} | ${g.detail} |`,
    ),
    '',
    `Summary: **${scorecard.summary.passed}** passed, **${scorecard.summary.failed}** failed, **${scorecard.summary.notRun}** not run (total ${scorecard.summary.total}).`,
  ];
  if (scorecard.slowestTests.length) {
    lines.push('', '### Slowest Tests (p95)', '', '| Project | Test | p95 (ms) |', '|---|---|---:|');
    for (const t of scorecard.slowestTests) {
      lines.push(`| ${t.project} | ${t.title} | ${t.p95DurationMs} |`);
    }
  }
  return lines.join('\n') + '\n';
}

export function generateScorecardFromDisk(rootDir = process.cwd()) {
  const execution = readJsonIfExists(resolve(rootDir, 'artifacts/execution.json'));
  const automationCoverage = readJsonIfExists(resolve(rootDir, 'artifacts/automation-coverage.json'));
  const secretScan = readJsonIfExists(resolve(rootDir, 'artifacts/security/secret-scan.json'));
  const enterprise = readJsonIfExists(resolve(rootDir, 'artifacts/enterprise/requirement-report.json'));
  const codeCoverage = readJsonIfExists(resolve(rootDir, 'artifacts/coverage/quality-gate.json'));
  const quarantine = existsSync(resolve(rootDir, 'specs/quarantine.json'))
    ? loadQuarantineManifest(resolve(rootDir, 'specs/quarantine.json'))
    : undefined;

  const flakeAnalysis =
    execution && !execution._corrupt
      ? analyzeFlakeHistory([execution], { quarantine, maxAllowedFlakeRate: 0, topSlowestCount: 5 })
      : null;

  return buildQualityScorecard({
    execution,
    automationCoverage,
    secretScan,
    enterprise,
    codeCoverage,
    flakeAnalysis,
  });
}

async function main() {
  const started = Date.now();
  const strict = process.argv.includes('--strict');
  const scorecard = generateScorecardFromDisk(process.cwd());
  const markdown = formatScorecardMarkdown(scorecard);

  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/quality-scorecard.json', JSON.stringify(scorecard, null, 2));
  writeFileSync('artifacts/quality-scorecard.md', markdown);

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + markdown);
  }

  writeResult('allure-results/quality-scorecard', {
    name: `Unified Quality Scorecard (${scorecard.decision})`,
    status: scorecard.decision === 'PASS' ? 'passed' : 'failed',
    message: `Decision=${scorecard.decision} (${scorecard.summary.passed} passed, ${scorecard.summary.failed} failed, ${scorecard.summary.notRun} not run)`,
    started,
    attachment: scorecard,
    tag: 'scorecard',
  });

  console.log(markdown);
  if (scorecard.decision === 'BLOCKED' || (strict && scorecard.decision !== 'PASS')) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
