import { loadSpecs } from '../src/sdd/spec.ts';
import { mkdirSync, writeFileSync } from 'node:fs';

const scenarios = loadSpecs();
const requirements = [...new Set(scenarios.map((s) => s.requirement))];
mkdirSync('artifacts', { recursive: true });

writeFileSync(
  'artifacts/traceability.json',
  JSON.stringify(
    {
      requirements,
      scenarios: scenarios.map(({ id, requirement, channel, title, tags, steps }) => ({
        id,
        requirement,
        channel,
        title,
        tags,
        stepCount: steps.length,
      })),
    },
    null,
    2,
  ),
);

const matrixLines = [
  '# Static Requirement Traceability Matrix',
  '',
  '> Static inventory generated from `specs/task-lab.yaml`. Observed pass/fail verification requires running `npm run coverage:automation -- web api`.',
  '',
  '| Requirement ID | Scenario ID | Channel | Title | Tags | Steps |',
  '|---|---|---|---|---|---:|',
  ...scenarios.map(
    (s) => `| ${s.requirement} | ${s.id} | ${s.channel} | ${s.title} | ${s.tags.join(' ')} | ${s.steps.length} |`,
  ),
  '',
  `Total: **${requirements.length} requirements** mapped across **${scenarios.length} executable scenarios**.`,
  '',
];
writeFileSync('artifacts/traceability-matrix.md', matrixLines.join('\n'));

console.log(
  `Validated ${scenarios.length} SDD scenarios across ${requirements.length} requirements; static traceability written to artifacts/traceability.json and artifacts/traceability-matrix.md (not execution results)`,
);
