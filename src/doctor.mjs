import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_TOOLS = [
  {name: 'claude', label: 'Claude Code CLI'},
  {name: 'codex', label: 'OpenAI Codex CLI'},
  {name: 'agy', label: 'Antigravity CLI'},
  {name: 'gemini', label: 'Gemini CLI'},
  {name: 'ollama', label: 'Ollama Local LLM'},
  {name: 'rtk', label: 'RTK Token Optimizer'},
  {name: 'git', label: 'Git (Shadow Checkpoints)'},
];

function findBinaryOnPath(bin, envPath = process.env.PATH || '') {
  const dirs = String(envPath).split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.join(dir, bin);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {}
  }
  return null;
}

function probeVersion(binPath) {
  try {
    const out = execFileSync(binPath, ['--version'], {
      encoding: 'utf8',
      timeout: 2500,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return out.split('\n')[0].slice(0, 80);
  } catch {
    return null;
  }
}

export function runDoctor({env = process.env, tools = DEFAULT_TOOLS, skipVersion = false} = {}) {
  const checks = tools.map((tool) => {
    const foundPath = findBinaryOnPath(tool.name, env.PATH || '');
    const version = foundPath && !skipVersion ? probeVersion(foundPath) : null;
    return {
      name: tool.name,
      label: tool.label,
      installed: Boolean(foundPath),
      path: foundPath,
      version,
    };
  });

  const installedCount = checks.filter((c) => c.installed).length;
  return {
    ok: true,
    nodeVersion: process.version,
    platform: `${os.platform()}/${os.arch()}`,
    installedCount,
    totalChecked: checks.length,
    checks,
  };
}
