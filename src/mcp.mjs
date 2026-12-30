import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';
import {clarifyRequirement} from './clarifier.mjs';
import {createShadowCheckpoint, listShadowCheckpoints} from './guard.mjs';
import {createInboxItem, listInboxItems} from './inbox.mjs';
import {rankSubscriptionPools} from './subscription-router.mjs';
import {addUnknown, listUnknowns, resolveUnknown} from './unknowns.mjs';

export const MCP_TOOLS = [
  {
    name: 'weiyang_clarify_requirement',
    description: 'Detect missing boundaries, scope, and high-risk operations before an AI agent edits code.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {type: 'string'},
        description: {type: 'string'},
        message: {type: 'string'},
        skipClarify: {type: 'boolean'},
      },
    },
  },
  {
    name: 'weiyang_unknown_ledger',
    description: 'Track, list, or resolve unconfirmed assumptions so agents never silently hallucinate.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {type: 'string', enum: ['list', 'add', 'resolve']},
        id: {type: 'string'},
        question: {type: 'string'},
        assumption: {type: 'string'},
        impact: {type: 'string'},
        resolution: {type: 'string'},
      },
    },
  },
  {
    name: 'weiyang_shadow_checkpoint',
    description: 'Create or list Shadow Git checkpoints before risky agent file edits.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {type: 'string', enum: ['create', 'list']},
        cwd: {type: 'string'},
        label: {type: 'string'},
      },
    },
  },
  {
    name: 'weiyang_subscription_router',
    description: 'Rank AI subscription pools by expiry urgency so expiring monthly/weekly quota is burned first.',
    inputSchema: {
      type: 'object',
      properties: {
        pools: {type: 'array', items: {type: 'object'}},
      },
    },
  },
  {
    name: 'weiyang_person_ask',
    description: 'Queue a human-in-the-loop approval or clarification question into the remote inbox (with optional webhook).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {type: 'string', enum: ['ask', 'list']},
        title: {type: 'string'},
        questions: {type: 'array', items: {type: 'string'}},
        options: {type: 'array', items: {type: 'string'}},
        notify: {type: 'boolean'},
      },
    },
  },
];

export async function handleMcpRequest(msg, {dataDir, env = process.env, fetchImpl = globalThis.fetch} = {}) {
  if (!msg || typeof msg !== 'object') return null;
  const {id, method, params = {}} = msg;

  if (method === 'notifications/initialized') {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: {tools: {}},
        serverInfo: {name: 'weiyang-ai', version: '1.0.0'},
      },
    };
  }

  if (method === 'tools/list') {
    return {jsonrpc: '2.0', id, result: {tools: MCP_TOOLS}};
  }

  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    try {
      let data;
      if (name === 'weiyang_clarify_requirement') {
        data = clarifyRequirement(args);
      } else if (name === 'weiyang_unknown_ledger') {
        const action = args.action || 'list';
        if (action === 'add') data = addUnknown({...args, dataDir});
        else if (action === 'resolve') data = resolveUnknown({...args, dataDir});
        else data = listUnknowns({...args, dataDir});
      } else if (name === 'weiyang_shadow_checkpoint') {
        const action = args.action || 'list';
        if (action === 'create') data = createShadowCheckpoint({...args, dataDir});
        else data = {checkpoints: listShadowCheckpoints({...args, dataDir})};
      } else if (name === 'weiyang_subscription_router') {
        const pools = Array.isArray(args.pools) && args.pools.length
          ? args.pools
          : [
              {id: 'claude-pro', name: 'Claude Pro', billingType: 'subscription', remainingPct: 65, hoursToReset: 14},
              {id: 'codex-plus', name: 'Codex Plus', billingType: 'subscription', remainingPct: 80, hoursToReset: 96},
              {id: 'api-payg', name: 'Pay-As-You-Go API', billingType: 'payg', remainingPct: 100, hoursToReset: 9999},
            ];
        data = rankSubscriptionPools(pools);
      } else if (name === 'weiyang_person_ask') {
        const action = args.action || 'ask';
        if (action === 'list') data = listInboxItems({status: args.status || 'pending'}, {dataDir});
        else data = await createInboxItem({...args, source: 'mcp'}, {dataDir, env, fetchImpl});
      } else {
        return {
          jsonrpc: '2.0',
          id,
          error: {code: -32601, message: `Unknown tool: ${name}`},
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{type: 'text', text: JSON.stringify(data, null, 2)}],
          structuredContent: data,
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{type: 'text', text: String(err?.message || err)}],
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: {code: -32601, message: `Method not found: ${method}`},
  };
}

export function startMcpStdioServer({dataDir, env = process.env, fetchImpl = globalThis.fetch} = {}) {
  const rl = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      process.stdout.write(`${JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}})}\n`);
      return;
    }
    const resp = await handleMcpRequest(msg, {dataDir, env, fetchImpl});
    if (resp) process.stdout.write(`${JSON.stringify(resp)}\n`);
  });
  return rl;
}

export function connectMcpClient({target = 'all', dryRun = false, configDir = os.homedir()} = {}) {
  const binPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/weiyang.mjs');
  const serverEntry = {
    command: 'node',
    args: [binPath, 'mcp'],
  };

  const targets = [];
  if (target === 'cursor' || target === 'all') {
    targets.push({name: 'cursor', filePath: path.join(configDir, '.cursor', 'mcp.json')});
  }
  if (target === 'claude' || target === 'all') {
    targets.push({name: 'claude', filePath: path.join(configDir, '.claude', 'mcp.json')});
  }

  const results = [];
  for (const t of targets) {
    let existing = {};
    if (fs.existsSync(t.filePath)) {
      try {
        existing = JSON.parse(fs.readFileSync(t.filePath, 'utf8'));
      } catch {}
    }
    const next = {
      ...existing,
      mcpServers: {
        ...(existing.mcpServers || {}),
        'weiyang-ai': serverEntry,
      },
    };
    if (!dryRun) {
      fs.mkdirSync(path.dirname(t.filePath), {recursive: true});
      fs.writeFileSync(t.filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    }
    results.push({target: t.name, filePath: t.filePath, dryRun, entry: serverEntry});
  }
  return {ok: true, results};
}
