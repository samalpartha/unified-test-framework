export interface ImpactRule {
  readonly prefix: string;
  readonly playwrightTags: readonly string[];
  readonly projects: readonly ('web' | 'api')[];
}

export interface AdvisoryImpactPlan {
  readonly changedFiles: readonly string[];
  readonly fallbackToFullSuite: boolean;
  readonly projects: readonly ('web' | 'api')[];
  readonly playwrightTags: readonly string[];
  readonly suggestedCommand: string;
  readonly rationale: string;
}

const IMPACT_RULES: readonly ImpactRule[] = [
  { prefix: 'src/web/', playwrightTags: ['@hybrid', '@cwv', '@network', '@intelligence', '@chaos', '@visual'], projects: ['web'] },
  { prefix: 'tests/local-web/', playwrightTags: ['@bvt', '@hybrid', '@a11y_extended', '@cwv', '@network', '@chaos'], projects: ['web'] },
  { prefix: 'src/api/', playwrightTags: ['@bvt', '@hybrid', '@openapi', '@fuzz', '@hygiene', '@realtime'], projects: ['api', 'web'] },
  { prefix: 'tests/local-api/', playwrightTags: ['@bvt', '@openapi', '@fuzz', '@security', '@realtime'], projects: ['api'] },
  { prefix: 'src/security/', playwrightTags: ['@security', '@fuzz', '@negative'], projects: ['api', 'web'] },
  { prefix: 'src/data/', playwrightTags: ['@security', '@test-data', '@negative'], projects: ['api'] },
  { prefix: 'contracts/', playwrightTags: ['@openapi', '@contract', '@fuzz', '@healthcare'], projects: ['api'] },
  { prefix: 'specs/roles/', playwrightTags: ['@security', '@test-data', '@negative'], projects: ['api'] },
  { prefix: 'specs/task-lab.yaml', playwrightTags: ['@bvt', '@smoke', '@uat'], projects: ['web', 'api'] },
  { prefix: 'demo/auth.mjs', playwrightTags: ['@security', '@negative', '@openapi'], projects: ['api'] },
  { prefix: 'demo/healthcare.mjs', playwrightTags: ['@healthcare', '@contract'], projects: ['api'] },
  { prefix: 'demo/app.js', playwrightTags: ['@bvt', '@hybrid', '@accessibility', '@cwv', '@memory'], projects: ['web'] },
  { prefix: 'demo/style.css', playwrightTags: ['@visual', '@cross_device', '@a11y_extended'], projects: ['web'] },
  { prefix: 'docs/', playwrightTags: [], projects: [] },
];

const ALWAYS_FULL_PREFIXES = ['playwright.config.ts', 'package.json', 'tsconfig.json', 'demo/server.mjs', '.github/'];

/**
 * Advisory change-impact mapper from changed git paths to targeted Playwright tags/projects.
 * Fails safe to the full suite whenever inputs are empty, unknown, or touch core config/server files.
 */
export function mapChangedFilesToImpactPlan(rawFiles: readonly string[]): AdvisoryImpactPlan {
  const changedFiles = rawFiles.map((f) => f.trim().replaceAll('\\', '/')).filter(Boolean);
  if (!changedFiles.length) {
    return {
      changedFiles: [],
      fallbackToFullSuite: true,
      projects: ['web', 'api'],
      playwrightTags: [],
      suggestedCommand: 'npm test',
      rationale: 'No changed files provided; defaulting safely to full suite.',
    };
  }

  // Docs-only changes need static lint/typecheck rather than full browser execution (advisory only).
  if (changedFiles.every((f) => f.startsWith('docs/') || f.endsWith('.md'))) {
    return {
      changedFiles,
      fallbackToFullSuite: false,
      projects: [],
      playwrightTags: [],
      suggestedCommand: 'npm run lint',
      rationale: 'Documentation-only changes detected (advisory; CI still enforces full release gates).',
    };
  }

  const tags = new Set<string>();
  const projects = new Set<'web' | 'api'>();
  let fallback = false;
  let reason = 'Mapped changed paths to targeted verification tags (advisory; always keep full suite as CI merge gate).';

  for (const file of changedFiles) {
    if (ALWAYS_FULL_PREFIXES.some((p) => file === p || file.startsWith(p))) {
      fallback = true;
      reason = `Core configuration or server file "${file}" changed; falling back to full suite.`;
      break;
    }
    const matched = IMPACT_RULES.filter((r) => file === r.prefix || file.startsWith(r.prefix));
    if (!matched.length) {
      fallback = true;
      reason = `Unmapped path "${file}" detected; failing safe to full suite.`;
      break;
    }
    for (const rule of matched) {
      for (const t of rule.playwrightTags) tags.add(t);
      for (const p of rule.projects) projects.add(p);
    }
  }

  if (fallback || !tags.size) {
    return {
      changedFiles,
      fallbackToFullSuite: true,
      projects: ['web', 'api'],
      playwrightTags: [],
      suggestedCommand: 'npm test',
      rationale: reason,
    };
  }

  const sortedTags = [...tags].sort();
  const sortedProjects = [...projects].sort();
  const projectFlags = sortedProjects.map((p) => `--project=${p}`).join(' ');
  const grepExpr = sortedTags.join('|');
  return {
    changedFiles,
    fallbackToFullSuite: false,
    projects: sortedProjects,
    playwrightTags: sortedTags,
    suggestedCommand: `npx playwright test -c playwright.config.ts ${projectFlags} --grep "${grepExpr}"`,
    rationale: reason,
  };
}
