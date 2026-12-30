import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_INBOX_DIR = path.join(os.homedir(), '.weiyang-ai');

function storePath(dataDir) {
  return path.join(dataDir, 'approval-inbox.jsonl');
}

function readAll(dataDir) {
  const file = storePath(dataDir);
  if (!fs.existsSync(file)) return [];
  const map = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const item = JSON.parse(trimmed);
      if (item?.id) map.set(item.id, item);
    } catch {}
  }
  return [...map.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function append(dataDir, record) {
  fs.mkdirSync(dataDir, {recursive: true});
  fs.appendFileSync(storePath(dataDir), `${JSON.stringify(record)}\n`, 'utf8');
}

function buildWebhookPayload(channel, item) {
  const lines = [
    `[Weiyang AI] ${item.title}`,
    `ID: ${item.id} | Kind: ${item.kind}`,
    ...(item.questions?.length ? [`Questions: ${item.questions.join(' / ')}`] : []),
    ...(item.options?.length ? [`Options: ${item.options.join(' | ')}`] : []),
  ];
  const text = lines.join('\n');
  if (channel === 'discord') return {content: text};
  if (channel === 'feishu') return {msg_type: 'text', content: {text}};
  if (channel === 'telegram') return {text};
  return {text}; // slack & generic webhook
}

export async function dispatchWebhookNotification(item, {env = process.env, fetchImpl = globalThis.fetch} = {}) {
  if (typeof fetchImpl !== 'function') return {sent: false, channel: null};
  const targets = [
    {channel: 'slack', url: env.SLACK_WEBHOOK_URL},
    {channel: 'discord', url: env.DISCORD_WEBHOOK_URL},
    {channel: 'feishu', url: env.FEISHU_WEBHOOK_URL},
    {channel: 'telegram', url: env.TELEGRAM_WEBHOOK_URL},
    {channel: 'generic', url: env.WEIYANG_WEBHOOK_URL},
  ].filter((t) => String(t.url || '').trim());

  if (!targets.length) return {sent: false, channel: null};
  const target = targets[0];
  try {
    const res = await fetchImpl(String(target.url).trim(), {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(buildWebhookPayload(target.channel, item)),
    });
    return {sent: Boolean(res?.ok), channel: target.channel};
  } catch {
    return {sent: false, channel: target.channel};
  }
}

export async function createInboxItem(
  {kind = 'clarify', title, project = 'default', questions = [], options = [], source = 'cli', notify = false} = {},
  {dataDir = DEFAULT_INBOX_DIR, env = process.env, fetchImpl = globalThis.fetch} = {},
) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw Object.assign(new Error('title is required'), {statusCode: 400});

  const item = {
    id: `inbox-${crypto.randomBytes(4).toString('hex')}`,
    kind: String(kind || 'clarify'),
    title: cleanTitle,
    project: String(project || 'default'),
    questions: Array.isArray(questions) ? questions.map((q) => String(q)) : [],
    options: Array.isArray(options) ? options.map((o) => String(o)) : [],
    source: String(source || 'cli'),
    status: 'pending',
    decision: null,
    notifiedChannel: null,
    createdAt: new Date().toISOString(),
  };

  if (notify) {
    const result = await dispatchWebhookNotification(item, {env, fetchImpl});
    if (result.sent) item.notifiedChannel = result.channel;
  }

  append(dataDir, item);
  return item;
}

export function decideInboxItem({id, selectedOption, notes = ''} = {}, {dataDir = DEFAULT_INBOX_DIR} = {}) {
  const targetId = String(id || '').trim();
  const choice = String(selectedOption || '').trim();
  if (!targetId || !choice) {
    throw Object.assign(new Error('id and selectedOption are required'), {statusCode: 400});
  }
  const all = readAll(dataDir);
  const existing = all.find((x) => x.id === targetId);
  if (!existing) throw Object.assign(new Error(`Inbox item not found: ${targetId}`), {statusCode: 404});

  const updated = {
    ...existing,
    status: 'decided',
    decision: {
      selectedOption: choice,
      notes: String(notes || '').trim(),
      decidedAt: new Date().toISOString(),
    },
  };
  append(dataDir, updated);
  return updated;
}

export function listInboxItems({status = 'all'} = {}, {dataDir = DEFAULT_INBOX_DIR} = {}) {
  const all = readAll(dataDir);
  const pendingCount = all.filter((x) => x.status === 'pending').length;
  const decidedCount = all.filter((x) => x.status === 'decided').length;
  const items = status === 'all' ? all : all.filter((x) => x.status === status);
  return {items, pendingCount, decidedCount};
}
