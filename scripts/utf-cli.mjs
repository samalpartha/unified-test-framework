import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSpecs } from '../src/sdd/spec.ts';
import { loadAllRoleManifests } from '../src/data/roles.ts';
import { loadOpenApiSpec } from '../src/api/openapi-validator.ts';
import { analyzeFlakeHistory, loadQuarantineManifest, validateQuarantineManifest } from '../src/quality/flake-tracker.ts';
import { loadAiGoldenDataset } from '../src/quality/ai-eval.ts';
import { mapChangedFilesToImpactPlan } from '../src/quality/impact-mapper.ts';
import { buildOtlpTracePayload } from '../src/observability/otlp-exporter.ts';
import { formatScorecardMarkdown, generateScorecardFromDisk } from './quality-scorecard.mjs';

function probeBinary(cmd, args = ['--version']) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', shell: false });
  if (res.status === 0) {
    const firstLine = (res.stdout || res.stderr || '').trim().split(/\r?\n/)[0] || 'available';
    return { available: true, detail: firstLine };
  }
  return { available: false, detail: 'not found on PATH' };
}

function runDoctor() {
  const checks = [];
  checks.push({ check: 'Node.js runtime', ok: Number(process.versions.node.split('.')[0]) >= 22, detail: `v${process.versions.node}` });
  checks.push({ check: 'Dependencies installed', ok: existsSync('node_modules'), detail: existsSync('node_modules') ? 'node_modules present' : 'run npm ci' });

  const java = probeBinary('java', ['-version']);
  checks.push({ check: 'Java (Allure reports)', ok: java.available, detail: java.detail });

  const docker = probeBinary('docker', ['--version']);
  checks.push({ check: 'Docker (enterprise/runners)', ok: docker.available, detail: docker.detail });

  const k6 = probeBinary('k6', ['version']);
  checks.push({ check: 'k6 (performance)', ok: k6.available, detail: k6.detail });

  try {
    const specs = loadSpecs();
    checks.push({ check: 'SDD specs', ok: true, detail: `${specs.length} valid scenarios` });
  } catch (err) {
    checks.push({ check: 'SDD specs', ok: false, detail: String(err) });
  }

  try {
    const roles = loadAllRoleManifests();
    checks.push({ check: 'Role manifests', ok: true, detail: `${roles.length} valid roles (${roles.map((r) => r.role).join(', ')})` });
  } catch (err) {
    checks.push({ check: 'Role manifests', ok: false, detail: String(err) });
  }

  try {
    const api = loadOpenApiSpec();
    checks.push({ check: 'OpenAPI contract', ok: true, detail: `v${api.openapi} · ${Object.keys(api.paths).length} paths` });
  } catch (err) {
    checks.push({ check: 'OpenAPI contract', ok: false, detail: String(err) });
  }

  try {
    const q = validateQuarantineManifest(loadQuarantineManifest());
    checks.push({ check: 'Quarantine policy', ok: q.valid, detail: `${q.active.length} active · ${q.expired.length} expired` });
  } catch (err) {
    checks.push({ check: 'Quarantine policy', ok: false, detail: String(err) });
  }

  try {
    const ai = loadAiGoldenDataset();
    checks.push({ check: 'AI eval golden dataset', ok: true, detail: `${ai.length} golden cases` });
  } catch (err) {
    checks.push({ check: 'AI eval golden dataset', ok: false, detail: String(err) });
  }

  console.log('\nUnified Test Framework — Environment & Spec Doctor\n');
  for (const c of checks) {
    console.log(`  [${c.ok ? 'OK' : 'WARN'}] ${c.check.padEnd(28)} ${c.detail}`);
  }
  console.log('');
}

function collectSpecFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectSpecFiles(full));
    else if (entry.endsWith('.spec.ts')) out.push(full);
  }
  return out;
}

function runTags() {
  const plan = JSON.parse(readFileSync('specs/coverage-plan.json', 'utf8'));
  const dirMap = { web: 'tests/local-web', api: 'tests/local-api', 'mobile-android': 'tests/mobile' };
  const sddText = readFileSync('specs/task-lab.yaml', 'utf8');

  console.log('\nRegistered Coverage Tags vs Spec Inventory\n');
  for (const [project, tagMinimums] of Object.entries(plan)) {
    const files = collectSpecFiles(dirMap[project] ?? '');
    const corpus = files.map((f) => readFileSync(f, 'utf8')).join('\n') + '\n' + sddText;
    console.log(`Project: ${project}`);
    for (const [tag, min] of Object.entries(tagMinimums)) {
      const mentions = corpus.split(tag).length - 1;
      console.log(`  ${tag.padEnd(18)} minimum=${String(min).padEnd(4)} source-mentions=${mentions}`);
    }
    console.log('');
  }
}

function runFlakes() {
  const execPath = resolve('artifacts/execution.json');
  if (!existsSync(execPath)) {
    console.error('No artifacts/execution.json found. Run `npm test` first.');
    process.exitCode = 1;
    return;
  }
  const snapshot = JSON.parse(readFileSync(execPath, 'utf8'));
  const quarantine = loadQuarantineManifest();
  const report = analyzeFlakeHistory([snapshot], { quarantine });
  console.log(JSON.stringify(report, null, 2));
  if (!report.gate) process.exitCode = 1;
}

function runScaffold(rawName, writeFlag) {
  const slug = (rawName || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) {
    console.error('Usage: npm run utf -- scaffold <feature-slug> [--write]');
    process.exitCode = 1;
    return;
  }
  const specPath = join('tests', 'local-web', `${slug}.spec.ts`);
  const template = `import { test, expect } from '../../src/fixtures/local';

test(
  '${slug} hybrid API precondition and UI flow',
  { tag: ['@hybrid', '@regression'] },
  async ({ hybridGate, page, session }) => {
    await hybridGate.assert([
      { path: '/health', expectedStatus: 200, maxLatencyMs: 2000 },
      { path: '/', expectedStatus: 200, maxLatencyMs: 2000 },
    ]);

    await page.goto('/?session=' + session);
    await expect(page.getByRole('heading', { name: 'Task Lab' })).toBeVisible();
  },
);
`;
  if (writeFlag) {
    if (existsSync(specPath)) {
      console.error(`Refusing to overwrite existing file: ${specPath}`);
      process.exitCode = 1;
      return;
    }
    mkdirSync(join('tests', 'local-web'), { recursive: true });
    writeFileSync(specPath, template);
    console.log(`Created starter spec: ${specPath}`);
  } else {
    console.log(`# Preview for ${specPath} (pass --write to create)\n`);
    console.log(template);
  }
}

function runOtlp() {
  const execPath = resolve('artifacts/execution.json');
  if (!existsSync(execPath)) {
    console.error('No artifacts/execution.json found. Run `npm test` first.');
    process.exitCode = 1;
    return;
  }
  const execution = JSON.parse(readFileSync(execPath, 'utf8'));
  const payload = buildOtlpTracePayload(execution);
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/otlp-traces.json', JSON.stringify(payload, null, 2));
  const spanCount = payload.resourceSpans[0].scopeSpans[0].spans.length;
  console.log(`Exported ${spanCount} OTLP/JSON spans to artifacts/otlp-traces.json`);
}

function runImpact(extraArgs) {
  let files = extraArgs.filter((a) => !a.startsWith('--'));
  if (!files.length) {
    const diff = spawnSync('git', ['diff', '--name-only', 'HEAD~1...HEAD'], { encoding: 'utf8', shell: false });
    if (diff.status === 0 && diff.stdout.trim()) {
      files = diff.stdout.trim().split(/\r?\n/);
    }
  }
  const plan = mapChangedFilesToImpactPlan(files);
  console.log(JSON.stringify(plan, null, 2));
}

async function main() {
  const [command = 'help', ...rest] = process.argv.slice(2);
  const [arg, flag] = rest;
  switch (command) {
    case 'doctor':
      runDoctor();
      break;
    case 'tags':
      runTags();
      break;
    case 'scorecard':
      console.log(formatScorecardMarkdown(generateScorecardFromDisk(process.cwd())));
      break;
    case 'flakes':
      runFlakes();
      break;
    case 'otlp':
      runOtlp();
      break;
    case 'impact':
      runImpact(rest);
      break;
    case 'scaffold':
      runScaffold(arg, flag === '--write');
      break;
    default:
      console.log([
        'Unified Test Framework CLI (npm run utf -- <command>)',
        '',
        'Commands:',
        '  doctor                     Check local runtimes, specs, roles, OpenAPI, AI evals, and quarantine',
        '  scorecard                  Print the Unified Quality Scorecard from observed artifacts',
        '  tags                       List coverage-plan tag minimums and spec mentions',
        '  flakes                     Analyze flake rate, p95 durations, and quarantine policy',
        '  otlp                       Export artifacts/execution.json as OpenTelemetry OTLP/JSON spans',
        '  impact [files...]          Compute advisory Playwright change-impact plan from git diff or paths',
        '  scaffold <slug> [--write]  Preview or create a starter hybrid Playwright spec',
      ].join('\n'));
      break;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
