import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSpecs } from '../src/sdd/spec.ts';
import { loadAllRoleManifests } from '../src/data/roles.ts';
import { scanRepository } from './secret-scan.mjs';

const JSON_DIRS = ['specs', 'contracts'];
const ROOT_JSON_FILES = ['package.json', 'tsconfig.json'];

function walkJson(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) files.push(...walkJson(full));
    else if (entry.endsWith('.json')) files.push(full);
  }
  return files;
}

async function main() {
  const errors = [];

  // 1. Strict JSON syntax validation across specs, contracts, and root manifests.
  const jsonFiles = [
    ...ROOT_JSON_FILES.map((f) => resolve(f)),
    ...JSON_DIRS.flatMap((d) => walkJson(resolve(d))),
  ];
  for (const file of jsonFiles) {
    try {
      JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      errors.push(`Invalid JSON in ${relative(process.cwd(), file)}: ${String(err)}`);
    }
  }

  // 2. Strict SDD specification schema validation.
  let sddCount = 0;
  try {
    sddCount = loadSpecs().length;
  } catch (err) {
    errors.push(`SDD validation failed: ${String(err)}`);
  }

  // 3. Strict declarative role manifest validation.
  let roleCount = 0;
  try {
    roleCount = loadAllRoleManifests().length;
  } catch (err) {
    errors.push(`Role manifest validation failed: ${String(err)}`);
  }

  // 4. Repository secret-leak scan.
  const secrets = scanRepository(process.cwd());
  if (!secrets.gate) {
    for (const f of secrets.findings) {
      errors.push(`Secret finding in ${f.file}:${f.line} (${f.rule}): ${f.description}`);
    }
  }

  const summary = {
    ok: errors.length === 0,
    checkedJsonFiles: jsonFiles.length,
    validatedSddScenarios: sddCount,
    validatedRoleManifests: roleCount,
    secretScanFiles: secrets.scannedFiles,
    errors,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
