import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_DATA_DIR = path.join(os.homedir(), '.weiyang-ai');

function runGit(cwd, args) {
  return execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
}

function ledgerPath(dataDir) {
  return path.join(dataDir, 'shadow-checkpoints.jsonl');
}

function readLedger(dataDir) {
  const file = ledgerPath(dataDir);
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function appendLedger(dataDir, record) {
  fs.mkdirSync(dataDir, {recursive: true});
  fs.appendFileSync(ledgerPath(dataDir), `${JSON.stringify(record)}\n`, 'utf8');
}

export function createShadowCheckpoint({cwd = process.cwd(), label = 'auto-checkpoint', dataDir = DEFAULT_DATA_DIR} = {}) {
  const resolvedCwd = path.resolve(cwd);
  const id = `cp-${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();

  let gitRoot = null;
  try {
    gitRoot = runGit(resolvedCwd, ['rev-parse', '--show-toplevel']);
  } catch {
    throw Object.assign(new Error(`Directory is not a git repository: ${resolvedCwd}`), {statusCode: 400});
  }

  const headCommit = runGit(gitRoot, ['rev-parse', 'HEAD']);
  const statusShort = runGit(gitRoot, ['status', '--porcelain']);
  let stashCommit = null;
  if (statusShort) {
    stashCommit = runGit(gitRoot, ['stash', 'create', `weiyang-shadow:${id}:${label}`]) || null;
  }

  const refCommit = stashCommit || headCommit;
  const refName = `refs/weiyang-shadow/${id}`;
  runGit(gitRoot, ['update-ref', refName, refCommit]);

  const checkpoint = {
    id,
    label: String(label || 'auto-checkpoint').trim(),
    cwd: gitRoot,
    headCommit,
    stashCommit,
    refCommit,
    refName,
    dirty: Boolean(statusShort),
    createdAt,
  };
  appendLedger(dataDir, checkpoint);
  return checkpoint;
}

export function listShadowCheckpoints({cwd, dataDir = DEFAULT_DATA_DIR} = {}) {
  const all = readLedger(dataDir).reverse();
  if (!cwd) return all;
  const norm = (p) => {
    try { return fs.realpathSync(p); } catch { return path.resolve(p); }
  };
  const target = norm(cwd);
  return all.filter((cp) => norm(cp.cwd) === target);
}

export function rollbackToShadowCheckpoint({checkpointId, confirmed = false, dataDir = DEFAULT_DATA_DIR} = {}) {
  if (confirmed !== true) {
    throw Object.assign(new Error('Rollback requires explicit confirmed: true'), {statusCode: 400});
  }
  const all = readLedger(dataDir);
  const cp = all.find((item) => item.id === checkpointId);
  if (!cp) {
    throw Object.assign(new Error(`Shadow checkpoint not found: ${checkpointId}`), {statusCode: 404});
  }

  runGit(cp.cwd, ['reset', '--hard', cp.headCommit]);
  if (cp.stashCommit) {
    runGit(cp.cwd, ['checkout', cp.stashCommit, '--', '.']);
  }

  return {
    ok: true,
    checkpointId: cp.id,
    cwd: cp.cwd,
    restoredCommit: cp.refCommit,
    rolledBackAt: new Date().toISOString(),
  };
}
