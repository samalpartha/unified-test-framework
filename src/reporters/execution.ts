import type { Reporter, FullConfig, Suite, TestCase, TestResult, FullResult, TestError } from '@playwright/test/reporter';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Machine-readable observed execution, including every attempt and undispatched tests. */
export default class ExecutionReporter implements Reporter {
  private tests: TestCase[] = [];
  private errors: string[] = [];
  onBegin(_config: FullConfig, suite: Suite) { this.tests = suite.allTests(); }
  onError(error: TestError) { this.errors.push(error.message ?? 'runner error'); }
  onEnd(result: FullResult) {
    const path = process.env.EXECUTION_REPORT || 'artifacts/execution.json';
    const tests = this.tests.map(t => ({
      id: t.id, project: t.parent.project()?.name ?? '', title: t.title, tags: t.tags,
      annotations: t.annotations.filter(a => a.type === 'requirement' || a.type === 'locator-healed'),
      expectedStatus: t.expectedStatus, outcome: t.outcome(),
      attempts: t.results.map(r => ({retry:r.retry,status:r.status,durationMs:r.duration,
        error:r.error?.message?.slice(0,1000)}))
    }));
    mkdirSync(dirname(path), {recursive:true});
    writeFileSync(path, JSON.stringify({version:1,status:result.status,errors:this.errors,tests},null,2));
  }
}
