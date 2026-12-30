import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {clarifyRequirement} from '../src/clarifier.mjs';
import {createDashboardServer} from '../src/dashboard.mjs';
import {runDoctor} from '../src/doctor.mjs';
import {createShadowCheckpoint, listShadowCheckpoints, rollbackToShadowCheckpoint} from '../src/guard.mjs';
import {createInboxItem, decideInboxItem, listInboxItems} from '../src/inbox.mjs';
import {connectMcpClient, handleMcpRequest} from '../src/mcp.mjs';
import {rankSubscriptionPools} from '../src/subscription-router.mjs';
import {addUnknown, listUnknowns, resolveUnknown} from '../src/unknowns.mjs';

function makeTmpDir(prefix = 'weiyang-ai-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('1. clarifier flags vague high-risk prompts and emits targeted questions', () => {
  const res = clarifyRequirement({message: 'refactor auth and deploy to production'});
  assert.equal(res.needsClarification, true);
  assert.equal(res.riskLevel, 'high');
  assert.ok(res.questions.length >= 1);
});

test('2. clarifier passes well-scoped requirements with explicit acceptance criteria', () => {
  const res = clarifyRequirement({
    title: 'Add health endpoint',
    description: 'Update src/dashboard.mjs endpoint /api/health to return JSON {ok: true}. Acceptance: must pass node --test.',
  });
  assert.equal(res.needsClarification, false);
  assert.ok(res.score >= 75);
});

test('3. subscription-router prioritizes soonest-expiring subscription over pay-as-you-go API', () => {
  const ranked = rankSubscriptionPools([
    {id: 'payg', name: 'PayG API', billingType: 'payg', remainingPct: 100, hoursToReset: 9999},
    {id: 'sub-far', name: 'Sub Far', billingType: 'subscription', remainingPct: 90, hoursToReset: 200},
    {id: 'sub-soon', name: 'Sub Soon', billingType: 'subscription', remainingPct: 70, hoursToReset: 12},
  ]);
  assert.equal(ranked.recommendedPoolId, 'sub-soon');
  assert.equal(ranked.ranked[0].urgency, 'critical');
  assert.equal(ranked.ranked[0].recommendation, 'burn_now');
});

test('4. unknowns ledger records, lists, and resolves open assumptions', () => {
  const dataDir = makeTmpDir();
  const added = addUnknown({question: 'Should API return snake_case?', assumption: 'camelCase', impact: 'high', dataDir});
  assert.match(added.id, /^unk-[a-f0-9]{8}$/);
  assert.equal(listUnknowns({status: 'open', dataDir}).openCount, 1);

  const resolved = resolveUnknown({id: added.id, resolution: 'Use camelCase', dataDir});
  assert.equal(resolved.status, 'resolved');
  assert.equal(listUnknowns({status: 'open', dataDir}).openCount, 0);
  assert.equal(listUnknowns({status: 'resolved', dataDir}).resolvedCount, 1);
});

test('5. inbox creates item, sends webhook notification via mock fetch, and records decision', async () => {
  const dataDir = makeTmpDir();
  const sent = [];
  const mockEndpoint = 'mock-slack-webhook-endpoint';
  const mockFetch = async (url, init) => {
    sent.push({url, init});
    return {ok: true, status: 200};
  };

  const item = await createInboxItem(
    {title: 'Approve DB index migration', options: ['Approve', 'Defer'], notify: true},
    {dataDir, env: {SLACK_WEBHOOK_URL: mockEndpoint}, fetchImpl: mockFetch},
  );
  assert.equal(item.notifiedChannel, 'slack');
  assert.equal(sent.length, 1);

  const decided = decideInboxItem({id: item.id, selectedOption: 'Approve', notes: 'LGTM'}, {dataDir});
  assert.equal(decided.status, 'decided');
  assert.equal(listInboxItems({status: 'decided'}, {dataDir}).decidedCount, 1);
});

test('6. guard creates Shadow Git checkpoint and rolls back modified workspace safely', () => {
  const repoDir = makeTmpDir('weiyang-git-');
  const dataDir = makeTmpDir('weiyang-guard-data-');
  execFileSync('git', ['init'], {cwd: repoDir, stdio: 'ignore'});
  execFileSync('git', ['config', 'user.email', 'test@example.com'], {cwd: repoDir, stdio: 'ignore'});
  execFileSync('git', ['config', 'user.name', 'Weiyang Test'], {cwd: repoDir, stdio: 'ignore'});

  const sampleFile = path.join(repoDir, 'app.txt');
  fs.writeFileSync(sampleFile, 'v1-clean\n', 'utf8');
  execFileSync('git', ['add', '.'], {cwd: repoDir, stdio: 'ignore'});
  execFileSync('git', ['commit', '-m', 'init'], {cwd: repoDir, stdio: 'ignore'});

  const cp = createShadowCheckpoint({cwd: repoDir, label: 'before-agent-edit', dataDir});
  assert.match(cp.id, /^cp-[a-f0-9]{8}$/);
  assert.equal(listShadowCheckpoints({cwd: repoDir, dataDir}).length, 1);

  // Agent breaks the file
  fs.writeFileSync(sampleFile, 'v2-broken\n', 'utf8');
  assert.throws(() => rollbackToShadowCheckpoint({checkpointId: cp.id, confirmed: false, dataDir}), (err) => err.statusCode === 400);

  const rb = rollbackToShadowCheckpoint({checkpointId: cp.id, confirmed: true, dataDir});
  assert.equal(rb.ok, true);
  assert.equal(fs.readFileSync(sampleFile, 'utf8'), 'v1-clean\n');
});

test('7. doctor scans local CLI environment and returns structured report', () => {
  const report = runDoctor({skipVersion: true});
  assert.equal(report.ok, true);
  assert.equal(report.totalChecked, 7);
  assert.ok(report.checks.some((c) => c.name === 'git'));
  assert.ok(report.checks.some((c) => c.name === 'claude'));
});

test('8. MCP server handles initialize and tools/list with 5 tools', async () => {
  const initResp = await handleMcpRequest({jsonrpc: '2.0', id: 1, method: 'initialize'});
  assert.equal(initResp.result.serverInfo.name, 'weiyang-ai');

  const listResp = await handleMcpRequest({jsonrpc: '2.0', id: 2, method: 'tools/list'});
  assert.equal(listResp.result.tools.length, 5);
  const names = listResp.result.tools.map((t) => t.name);
  assert.ok(names.includes('weiyang_clarify_requirement'));
  assert.ok(names.includes('weiyang_subscription_router'));
});

test('9. MCP server executes tools/call for clarify and subscription router', async () => {
  const dataDir = makeTmpDir();
  const clarifyResp = await handleMcpRequest(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {name: 'weiyang_clarify_requirement', arguments: {message: 'delete production database'}},
    },
    {dataDir},
  );
  assert.equal(clarifyResp.result.structuredContent.riskLevel, 'high');

  const routeResp = await handleMcpRequest(
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {name: 'weiyang_subscription_router', arguments: {}},
    },
    {dataDir},
  );
  assert.ok(routeResp.result.structuredContent.recommendedPoolId);
});

test('10. connectMcpClient writes valid mcp.json in dry-run and real mode', () => {
  const cfgDir = makeTmpDir('weiyang-mcp-cfg-');
  const dry = connectMcpClient({target: 'all', dryRun: true, configDir: cfgDir});
  assert.equal(dry.results.length, 2);
  assert.equal(fs.existsSync(path.join(cfgDir, '.cursor', 'mcp.json')), false);

  connectMcpClient({target: 'cursor', dryRun: false, configDir: cfgDir});
  const written = JSON.parse(fs.readFileSync(path.join(cfgDir, '.cursor', 'mcp.json'), 'utf8'));
  assert.equal(written.mcpServers['weiyang-ai'].command, 'node');
});

test('11. dashboard HTTP server serves /api/health and /api/clarify', async () => {
  const dataDir = makeTmpDir('weiyang-ui-');
  const server = createDashboardServer({dataDir});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.service, 'weiyang-ai');

    const clarifyRes = await fetch(`${base}/api/clarify`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({message: 'optimize login'}),
    });
    assert.equal(clarifyRes.status, 200);
    const clarify = await clarifyRes.json();
    assert.equal(clarify.ok, true);
    assert.equal(clarify.needsClarification, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
