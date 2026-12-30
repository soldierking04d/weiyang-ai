import http from 'node:http';
import {clarifyRequirement} from './clarifier.mjs';
import {runDoctor} from './doctor.mjs';
import {createShadowCheckpoint, DEFAULT_DATA_DIR, listShadowCheckpoints, rollbackToShadowCheckpoint} from './guard.mjs';
import {createInboxItem, decideInboxItem, listInboxItems} from './inbox.mjs';
import {rankSubscriptionPools} from './subscription-router.mjs';
import {addUnknown, listUnknowns, resolveUnknown} from './unknowns.mjs';

const DEFAULT_POOLS = [
  {id: 'claude-pro', name: 'Claude Pro (Monthly)', provider: 'anthropic', billingType: 'subscription', remainingPct: 68, hoursToReset: 14},
  {id: 'codex-plus', name: 'Codex Plus (Weekly)', provider: 'openai', billingType: 'subscription', remainingPct: 82, hoursToReset: 52},
  {id: 'gemini-pro', name: 'Gemini Pro (Monthly)', provider: 'google', billingType: 'subscription', remainingPct: 45, hoursToReset: 110},
  {id: 'ollama-local', name: 'Ollama Local LLM', provider: 'local', billingType: 'local', remainingPct: 100, hoursToReset: 9999},
  {id: 'payg-api', name: 'Pay-As-You-Go API', provider: 'api', billingType: 'payg', remainingPct: 100, hoursToReset: 9999},
];

function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Weiyang AI — Chat + Live Canvas Control Plane</title>
  <style>
    :root { color-scheme: dark; --bg: #0b0f17; --panel: #131a26; --border: #253047; --text: #e6edf3; --muted: #94a3b8; --accent: #38bdf8; --ok: #22c55e; --warn: #f59e0b; --danger: #ef4444; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    header { display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; border-bottom: 1px solid var(--border); background: #0f1522; }
    header h1 { margin: 0; font-size: 16px; letter-spacing: 0.4px; }
    .layout { display: grid; grid-template-columns: 360px 1fr; gap: 16px; padding: 16px; min-height: calc(100vh - 58px); }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
    .panel { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .panel h2 { margin: 0; font-size: 14px; color: var(--accent); }
    .canvas-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; align-content: start; }
    textarea, input { width: 100%; background: #0b0f17; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-family: inherit; }
    button { background: #1e293b; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 7px 12px; cursor: pointer; font-size: 12px; }
    button.primary { background: #0284c7; border-color: #0284c7; font-weight: 600; }
    button:hover { opacity: 0.9; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px; border-radius: 8px; background: rgba(15,23,42,0.7); border: 1px solid rgba(148,163,184,0.12); font-size: 12px; }
    .muted { color: var(--muted); font-size: 12px; }
    .badge { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; background: #1e293b; }
    .badge.burn { background: #7f1d1d; }
    .badge.ok { background: #14532d; }
    .stack { display: flex; flex-direction: column; gap: 8px; }
    pre { margin: 0; white-space: pre-wrap; font-size: 12px; background: #0b0f17; padding: 8px; border-radius: 8px; border: 1px solid var(--border); }
  </style>
</head>
<body>
  <header>
    <h1>Weiyang AI · Local Multi-AI Governance &amp; Live Canvas</h1>
    <button id="refreshBtn" type="button">Refresh Canvas</button>
  </header>
  <main class="layout">
    <section class="panel">
      <h2>Requirement Clarifier (Ask-Before-Act)</h2>
      <div class="muted">Screen prompts for missing boundaries, acceptance criteria, or high-risk ops before dispatching to any AI agent.</div>
      <textarea id="promptInput" rows="5" placeholder="e.g. Refactor auth module and deploy to production..."></textarea>
      <div style="display:flex;gap:8px;">
        <button id="clarifyBtn" class="primary" type="button">Check Clarity</button>
        <button id="toInboxBtn" type="button">Send to Approval Inbox</button>
      </div>
      <pre id="clarifyOutput">Ready.</pre>
    </section>
    <section class="canvas-grid">
      <div class="panel">
        <h2>Subscription Expiry Burn Ranking</h2>
        <div id="quotaList" class="stack"></div>
      </div>
      <div class="panel">
        <h2>Remote Approval Inbox</h2>
        <div id="inboxList" class="stack"></div>
      </div>
      <div class="panel">
        <h2>Unknowns &amp; Assumptions Ledger</h2>
        <div id="unknownsList" class="stack"></div>
      </div>
      <div class="panel">
        <h2>Shadow Git Checkpoints &amp; CLI Doctor</h2>
        <div id="guardList" class="stack"></div>
      </div>
    </section>
  </main>
  <script>
    function el(tag, text, cls) {
      const node = document.createElement(tag);
      if (text !== null && text !== undefined) node.textContent = String(text);
      if (cls) node.className = cls;
      return node;
    }
    async function api(url, opts) {
      const r = await fetch(url, {headers: {'content-type': 'application/json'}, ...(opts || {})});
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
      return data;
    }
    async function loadCanvas() {
      const [quota, inbox, unknowns, cps, doc] = await Promise.all([
        api('/api/quota/ranking'),
        api('/api/inbox?status=pending'),
        api('/api/unknowns?status=open'),
        api('/api/checkpoints'),
        api('/api/doctor'),
      ]);

      const qBox = document.getElementById('quotaList');
      qBox.replaceChildren();
      (quota.ranked || []).forEach((p, idx) => {
        const r = el('div', null, 'row');
        const left = el('div');
        left.append(el('strong', '#' + (idx + 1) + ' ' + p.name), el('div', p.remainingPct + '% left · ' + p.hoursToReset + 'h to reset', 'muted'));
        const badge = el('span', p.recommendation, 'badge ' + (p.urgency === 'critical' ? 'burn' : 'ok'));
        r.append(left, badge);
        qBox.append(r);
      });

      const iBox = document.getElementById('inboxList');
      iBox.replaceChildren();
      if (!(inbox.items || []).length) iBox.append(el('div', 'No pending approvals.', 'muted'));
      (inbox.items || []).slice(0, 5).forEach((item) => {
        const r = el('div', null, 'row');
        r.append(el('div', item.title));
        const btn = el('button', 'Approve');
        btn.onclick = async () => {
          await api('/api/inbox/decide', {method: 'POST', body: JSON.stringify({id: item.id, selectedOption: (item.options && item.options[0]) || 'Approved'})});
          loadCanvas();
        };
        r.append(btn);
        iBox.append(r);
      });

      const uBox = document.getElementById('unknownsList');
      uBox.replaceChildren();
      if (!(unknowns.items || []).length) uBox.append(el('div', 'No open unknowns.', 'muted'));
      (unknowns.items || []).slice(0, 5).forEach((u) => {
        const r = el('div', null, 'row');
        r.append(el('div', u.question));
        const btn = el('button', 'Resolve');
        btn.onclick = async () => {
          await api('/api/unknowns/resolve', {method: 'POST', body: JSON.stringify({id: u.id, resolution: 'Resolved in Canvas'})});
          loadCanvas();
        };
        r.append(btn);
        uBox.append(r);
      });

      const gBox = document.getElementById('guardList');
      gBox.replaceChildren();
      gBox.append(el('div', 'Detected CLIs: ' + doc.installedCount + '/' + doc.totalChecked + ' (' + doc.nodeVersion + ')', 'muted'));
      if (!(cps.checkpoints || []).length) gBox.append(el('div', 'No shadow checkpoints yet.', 'muted'));
      (cps.checkpoints || []).slice(0, 4).forEach((cp) => {
        const r = el('div', null, 'row');
        r.append(el('div', cp.label + ' (' + cp.id + ')'));
        gBox.append(r);
      });
    }

    document.getElementById('clarifyBtn').onclick = async () => {
      const message = document.getElementById('promptInput').value;
      const out = await api('/api/clarify', {method: 'POST', body: JSON.stringify({message})});
      document.getElementById('clarifyOutput').textContent = JSON.stringify(out, null, 2);
    };
    document.getElementById('toInboxBtn').onclick = async () => {
      const message = document.getElementById('promptInput').value.trim();
      if (!message) return;
      await api('/api/inbox', {method: 'POST', body: JSON.stringify({title: message.slice(0, 80), questions: [message], options: ['Approve', 'Revise']})});
      loadCanvas();
    };
    document.getElementById('refreshBtn').onclick = loadCanvas;
    loadCanvas();
  </script>
</body>
</html>`;
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'});
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export function createDashboardServer({dataDir = DEFAULT_DATA_DIR, env = process.env, fetchImpl = globalThis.fetch} = {}) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/') {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
        return res.end(renderDashboardHtml());
      }
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {ok: true, service: 'weiyang-ai', version: '1.0.0'});
      }
      if (req.method === 'GET' && pathname === '/api/doctor') {
        return sendJson(res, 200, runDoctor({env, skipVersion: true}));
      }
      if (req.method === 'POST' && pathname === '/api/clarify') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, {ok: true, ...clarifyRequirement(body)});
      }
      if (req.method === 'GET' && pathname === '/api/quota/ranking') {
        return sendJson(res, 200, {ok: true, ...rankSubscriptionPools(DEFAULT_POOLS)});
      }
      if (pathname === '/api/inbox' && req.method === 'GET') {
        const status = url.searchParams.get('status') || 'all';
        return sendJson(res, 200, {ok: true, ...listInboxItems({status}, {dataDir})});
      }
      if (pathname === '/api/inbox' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const item = await createInboxItem(body, {dataDir, env, fetchImpl});
        return sendJson(res, 201, {ok: true, item});
      }
      if (pathname === '/api/inbox/decide' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const item = decideInboxItem(body, {dataDir});
        return sendJson(res, 200, {ok: true, item});
      }
      if (pathname === '/api/unknowns' && req.method === 'GET') {
        const status = url.searchParams.get('status') || 'all';
        return sendJson(res, 200, {ok: true, ...listUnknowns({status, dataDir})});
      }
      if (pathname === '/api/unknowns' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 201, {ok: true, item: addUnknown({...body, dataDir})});
      }
      if (pathname === '/api/unknowns/resolve' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, {ok: true, item: resolveUnknown({...body, dataDir})});
      }
      if (pathname === '/api/checkpoints' && req.method === 'GET') {
        return sendJson(res, 200, {ok: true, checkpoints: listShadowCheckpoints({dataDir})});
      }
      if (pathname === '/api/checkpoints' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 201, {ok: true, checkpoint: createShadowCheckpoint({...body, dataDir})});
      }
      if (pathname === '/api/checkpoints/rollback' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, rollbackToShadowCheckpoint({...body, dataDir}));
      }

      return sendJson(res, 404, {ok: false, error: 'Not found'});
    } catch (err) {
      return sendJson(res, err?.statusCode || 400, {ok: false, error: String(err?.message || err)});
    }
  });
}

export function startDashboardServer({port = 8390, host = '127.0.0.1', dataDir = DEFAULT_DATA_DIR} = {}) {
  const server = createDashboardServer({dataDir});
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}
