#!/usr/bin/env node
import {clarifyRequirement} from '../src/clarifier.mjs';
import {startDashboardServer} from '../src/dashboard.mjs';
import {runDoctor} from '../src/doctor.mjs';
import {createShadowCheckpoint, listShadowCheckpoints, rollbackToShadowCheckpoint} from '../src/guard.mjs';
import {createInboxItem, decideInboxItem, listInboxItems} from '../src/inbox.mjs';
import {connectMcpClient, startMcpStdioServer} from '../src/mcp.mjs';
import {rankSubscriptionPools} from '../src/subscription-router.mjs';
import {addUnknown, listUnknowns, resolveUnknown} from '../src/unknowns.mjs';

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return {positional, flags};
}

function printHelp() {
  console.log(`Weiyang AI v1.0.0 — Zero-Dependency Multi-AI Governance & Control Plane

Usage:
  weiyang doctor                                 Check local AI CLIs (claude, codex, agy, gemini, ollama, rtk, git)
  weiyang clarify "<prompt>"                     Run Ask-Before-Act requirement clarity check
  weiyang route                                  Show expiry-first subscription quota burn ranking
  weiyang guard checkpoint --label "<msg>"       Create a Shadow Git checkpoint
  weiyang guard list                             List Shadow Git checkpoints
  weiyang guard rollback --id <cp-id> --confirm  Rollback to a Shadow Git checkpoint
  weiyang unknowns add "<question>"              Record an unconfirmed assumption
  weiyang unknowns list                          List open/resolved unknowns
  weiyang inbox list                             List pending human approvals
  weiyang inbox ask --title "<title>"            Create an approval item (--notify to trigger webhook)
  weiyang inbox decide --id <id> --option "<o>"  Record a decision
  weiyang mcp                                    Start stdio JSON-RPC 2.0 MCP Server
  weiyang connect --target cursor|claude|all     Inject MCP config into Cursor / Claude Code (--dry-run supported)
  weiyang ui --port 8390                         Launch local dark-mode Chat + Canvas web dashboard
`);
}

async function main() {
  const {positional, flags} = parseArgs(process.argv.slice(2));
  const [cmd, sub] = positional;

  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  if (cmd === 'doctor') {
    console.log(JSON.stringify(runDoctor(), null, 2));
    return;
  }

  if (cmd === 'clarify') {
    const text = positional.slice(1).join(' ') || String(flags.message || '');
    console.log(JSON.stringify(clarifyRequirement({message: text, skipClarify: Boolean(flags.skip)}), null, 2));
    return;
  }

  if (cmd === 'route') {
    const sample = [
      {id: 'claude-pro', name: 'Claude Pro', billingType: 'subscription', remainingPct: 68, hoursToReset: 14},
      {id: 'codex-plus', name: 'Codex Plus', billingType: 'subscription', remainingPct: 82, hoursToReset: 52},
      {id: 'gemini-pro', name: 'Gemini Pro', billingType: 'subscription', remainingPct: 45, hoursToReset: 110},
      {id: 'payg-api', name: 'Pay-As-You-Go API', billingType: 'payg', remainingPct: 100, hoursToReset: 9999},
    ];
    console.log(JSON.stringify(rankSubscriptionPools(sample), null, 2));
    return;
  }

  if (cmd === 'guard') {
    if (sub === 'checkpoint') {
      console.log(JSON.stringify(createShadowCheckpoint({cwd: flags.cwd || process.cwd(), label: flags.label || 'cli-checkpoint'}), null, 2));
      return;
    }
    if (sub === 'rollback') {
      console.log(JSON.stringify(rollbackToShadowCheckpoint({checkpointId: flags.id, confirmed: Boolean(flags.confirm)}), null, 2));
      return;
    }
    console.log(JSON.stringify({checkpoints: listShadowCheckpoints({cwd: flags.cwd})}, null, 2));
    return;
  }

  if (cmd === 'unknowns') {
    if (sub === 'add') {
      const question = positional.slice(2).join(' ') || String(flags.question || '');
      console.log(JSON.stringify(addUnknown({question, assumption: flags.assumption || '', impact: flags.impact || 'medium'}), null, 2));
      return;
    }
    if (sub === 'resolve') {
      console.log(JSON.stringify(resolveUnknown({id: flags.id, resolution: flags.resolution || 'Confirmed'}), null, 2));
      return;
    }
    console.log(JSON.stringify(listUnknowns({status: flags.status || 'all'}), null, 2));
    return;
  }

  if (cmd === 'inbox') {
    if (sub === 'ask') {
      const item = await createInboxItem({
        title: flags.title || positional.slice(2).join(' '),
        questions: flags.question ? [flags.question] : [],
        options: flags.options ? String(flags.options).split(',') : ['Approve', 'Reject'],
        notify: Boolean(flags.notify),
      });
      console.log(JSON.stringify(item, null, 2));
      return;
    }
    if (sub === 'decide') {
      console.log(JSON.stringify(decideInboxItem({id: flags.id, selectedOption: flags.option, notes: flags.notes || ''}), null, 2));
      return;
    }
    console.log(JSON.stringify(listInboxItems({status: flags.status || 'pending'}), null, 2));
    return;
  }

  if (cmd === 'mcp') {
    startMcpStdioServer();
    return;
  }

  if (cmd === 'connect') {
    const res = connectMcpClient({
      target: String(flags.target || 'all'),
      dryRun: Boolean(flags['dry-run']),
      configDir: flags['config-dir'] || undefined,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'ui') {
    const port = Number(flags.port || 8390);
    await startDashboardServer({port});
    console.log(`Weiyang AI Dashboard running on local loopback port ${port}`);
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(String(err?.message || err));
  process.exit(1);
});
