import console from 'node:console';
import { appendFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';

const { GITEA_HOST, GITEA_HISTORY_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_OUTPUT } =
  process.env;
const runId = Number(GITHUB_RUN_ID);

async function getRunData(url) {
  const response = await globalThis.fetch(url, {
    headers: { Authorization: `token ${GITEA_HISTORY_TOKEN}` },
    redirect: 'error',
    signal: globalThis.AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Could not read Gitea Actions history');
  return response.json();
}

async function findPreviousRun() {
  if (
    !GITEA_HOST ||
    !GITEA_HISTORY_TOKEN ||
    !GITHUB_REPOSITORY ||
    !Number.isSafeInteger(runId) ||
    runId < 1
  ) {
    throw new Error('Missing Gitea Actions context');
  }

  const actions = new URL(
    `${GITEA_HOST.replace(/\/+$/, '')}/api/v1/repos/${GITHUB_REPOSITORY}/actions/`
  );
  const current = await getRunData(new URL(`runs/${runId}`, actions));
  if (current.id !== runId || typeof current.path !== 'string') {
    throw new Error('Gitea returned a different run');
  }

  const [workflow, ref] = current.path.split('@refs/');
  if (!workflow || !ref) throw new Error('Gitea did not identify the workflow ref');

  const list = new URL(`workflows/${encodeURIComponent(workflow)}/runs`, actions);
  list.searchParams.set('limit', '50');
  if (ref.startsWith('heads/')) {
    list.searchParams.set('branch', ref.slice('heads/'.length));
  } else {
    list.searchParams.set('event', current.event);
  }

  let oldestSeen = Number.POSITIVE_INFINITY;
  for (let page = 1; ; page++) {
    list.searchParams.set('page', String(page));
    const { workflow_runs: runs } = await getRunData(list);
    if (runs.length === 0) return null;

    const oldest = Math.min(...runs.map((run) => run.id));
    if (!Number.isSafeInteger(oldest) || oldest >= oldestSeen) {
      throw new Error('Gitea did not advance through workflow history');
    }
    oldestSeen = oldest;

    const previous = runs
      .filter((run) => run.id < runId && run.path === current.path)
      .sort((left, right) => right.id - left.id)[0];
    if (previous) return previous;
  }
}

let recovered = false;
try {
  const previous = await findPreviousRun();
  if (previous) {
    console.log(
      `Previous monitoring run ${previous.id}: ${previous.status}/${previous.conclusion ?? 'pending'}.`
    );
    recovered = previous.status === 'completed' && previous.conclusion === 'failure';
  } else {
    console.log('No previous monitoring run for this ref.');
  }
} catch {
  console.warn(
    '::warning::Could not verify the previous monitoring run. Recovery notification skipped.'
  );
}
appendFileSync(GITHUB_OUTPUT, `recovered=${recovered}\n`);
