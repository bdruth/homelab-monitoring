import console from 'node:console';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const reportPath = process.env.MONITORING_RAW_REPORT;
const labels = new Map([
  ['Dashboard application health check', 'Dashboard'],
  ['Indexer application health check', 'Indexer'],
  ['Session archive application health check', 'Session archive'],
  ['Short links application health check', 'Short links'],
  ['Workflow application health check', 'Workflow'],
]);
const states = new Map([...labels.keys()].map((title) => [title, new Set()]));

try {
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  if (!Array.isArray(report?.suites)) throw new Error('Missing suite list');

  const pending = [...report.suites];
  while (pending.length) {
    const suite = pending.pop();
    pending.push(...(suite.suites ?? []));
    for (const spec of suite.specs ?? []) {
      if (!states.has(spec.title)) continue;
      for (const test of spec.tests ?? []) states.get(spec.title).add(test.status);
    }
  }
} catch {
  console.error('Could not read the monitoring results.');
  for (const status of states.values()) status.clear();
  process.exitCode = 1;
} finally {
  if (reportPath) rmSync(reportPath, { force: true });
}

const outcomes = [
  ['unexpected', 'failed'],
  ['flaky', 'flaky'],
  ['expected', 'passed'],
  ['skipped', 'skipped'],
];
const checks = [...labels].map(([title, name]) => ({
  name,
  status: outcomes.find(([outcome]) => states.get(title).has(outcome))?.[1] ?? 'unavailable',
}));
const failed = checks.filter(({ status }) => status === 'failed').map(({ name }) => name);
appendFileSync(process.env.GITHUB_OUTPUT, 'app_failure=' + failed.join(', ') + '\n');

mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/monitoring-summary.json', JSON.stringify({ checks }, null, 2) + '\n');
for (const { name, status } of checks) console.log(name + ': ' + status);
console.log(checks.filter(({ status }) => status === 'passed').length + ' passed');
