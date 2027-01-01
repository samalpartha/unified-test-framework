import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeResult } from './allure-result.mjs';

const SECRET_RULES = [
  { id: 'private-key', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g, description: 'Private key material detected' },
  { id: 'github-pat', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, description: 'GitHub token detected' },
  { id: 'github-fine-grained', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, description: 'GitHub fine-grained PAT detected' },
  { id: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, description: 'AWS access key ID detected' },
  { id: 'slack-token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, description: 'Slack API token detected' },
  {
    id: 'hardcoded-secret-assignment',
    pattern: /\b(?:LT_ACCESS_KEY|API_TOKEN|WEB_PASSWORD)\s*=\s*(?!["']?\$\{)(?!["']?\$[A-Z_])(?!["']?(?:example|placeholder|changeme|your[_-]|synthetic|dummy|test)["']?\b)([^\s"'`#]{8,})/g,
    description: 'Non-placeholder secret assignment detected',
  },
];

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'artifacts',
  'allure-results',
  'allure-report',
  'playwright-report',
  'mobilewright-report',
  'test-results',
  'reports',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.yml', '.yaml',
  '.md', '.txt', '.sh', '.html', '.css', '.env', '.example', '.dot',
]);

/** Pure text scanner exported for deterministic unit testing. */
export function scanTextForSecrets(text, filePath = '<memory>') {
  const findings = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of SECRET_RULES) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        findings.push({
          file: filePath,
          line: i + 1,
          rule: rule.id,
          description: rule.description,
        });
      }
    }
  }
  return findings;
}

function collectFiles(rootDir) {
  const out = [];
  function walk(dir) {
    for (const entry of readdirSync(dir)) {
      if (IGNORED_DIRS.has(entry)) continue;
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else if (st.isFile() && st.size <= 1024 * 1024) {
        const lower = entry.toLowerCase();
        const isDockerfileOrJenkins = lower === 'dockerfile' || lower === 'jenkinsfile' || lower === 'codeowners';
        const dotIdx = lower.lastIndexOf('.');
        const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
        if (isDockerfileOrJenkins || TEXT_EXTENSIONS.has(ext)) {
          // Never scan a local gitignored .env file; warn only on committed templates/source.
          if (lower === '.env') continue;
          out.push(full);
        }
      }
    }
  }
  walk(rootDir);
  return out;
}

export function scanRepository(rootDir = process.cwd()) {
  const files = collectFiles(rootDir);
  const findings = [];
  for (const file of files) {
    const rel = relative(rootDir, file).replaceAll('\\', '/');
    const content = readFileSync(file, 'utf8');
    findings.push(...scanTextForSecrets(content, rel));
  }
  return { scannedFiles: files.length, findings, gate: findings.length === 0 };
}

async function main() {
  const started = Date.now();
  const report = scanRepository(process.cwd());
  mkdirSync('artifacts/security', { recursive: true });
  writeFileSync('artifacts/security/secret-scan.json', JSON.stringify(report, null, 2));
  writeResult('allure-results/secret-scan', {
    name: 'Repository secret scan gate',
    status: report.gate ? 'passed' : 'failed',
    message: report.gate
      ? `Scanned ${report.scannedFiles} files; 0 potential secrets detected`
      : `Detected ${report.findings.length} potential secret finding(s)`,
    started,
    attachment: report,
    tag: 'security',
  });
  console.log(JSON.stringify(report, null, 2));
  if (!report.gate) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
