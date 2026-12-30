import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_UNKNOWNS_DIR = path.join(os.homedir(), '.weiyang-ai');

function storePath(dataDir) {
  return path.join(dataDir, 'unknowns-ledger.jsonl');
}

function readAll(dataDir) {
  const file = storePath(dataDir);
  if (!fs.existsSync(file)) return [];
  const map = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj?.id) map.set(obj.id, obj);
    } catch {}
  }
  return [...map.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function append(dataDir, obj) {
  fs.mkdirSync(dataDir, {recursive: true});
  fs.appendFileSync(storePath(dataDir), `${JSON.stringify(obj)}\n`, 'utf8');
}

export function addUnknown({question, assumption = '', impact = 'medium', project = 'default', source = 'cli', dataDir = DEFAULT_UNKNOWNS_DIR} = {}) {
  const q = String(question || '').trim();
  if (!q) {
    throw Object.assign(new Error('question is required'), {statusCode: 400});
  }
  const item = {
    id: `unk-${crypto.randomBytes(4).toString('hex')}`,
    question: q,
    assumption: String(assumption || '').trim(),
    impact: ['low', 'medium', 'high'].includes(String(impact)) ? String(impact) : 'medium',
    project: String(project || 'default').trim(),
    source: String(source || 'cli').trim(),
    status: 'open',
    resolution: null,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
  };
  append(dataDir, item);
  return item;
}

export function resolveUnknown({id, resolution = 'Confirmed', dataDir = DEFAULT_UNKNOWNS_DIR} = {}) {
  const targetId = String(id || '').trim();
  if (!targetId) throw Object.assign(new Error('id is required'), {statusCode: 400});
  const all = readAll(dataDir);
  const existing = all.find((x) => x.id === targetId);
  if (!existing) throw Object.assign(new Error(`Unknown item not found: ${targetId}`), {statusCode: 404});

  const updated = {
    ...existing,
    status: 'resolved',
    resolution: String(resolution || 'Confirmed').trim(),
    resolvedAt: new Date().toISOString(),
  };
  append(dataDir, updated);
  return updated;
}

export function listUnknowns({status = 'all', project, dataDir = DEFAULT_UNKNOWNS_DIR} = {}) {
  const all = readAll(dataDir);
  const byProject = project ? all.filter((x) => x.project === project) : all;
  const openCount = byProject.filter((x) => x.status !== 'resolved').length;
  const resolvedCount = byProject.filter((x) => x.status === 'resolved').length;
  const items =
    status === 'open'
      ? byProject.filter((x) => x.status !== 'resolved')
      : status === 'resolved'
        ? byProject.filter((x) => x.status === 'resolved')
        : byProject;
  return {items, openCount, resolvedCount};
}
