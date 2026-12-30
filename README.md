# Weiyang AI (`weiyang-ai`)

> **Zero-Dependency Local Multi-AI Governance, Subscription Expiry Quota Router, Shadow Git Guard & MCP Control Plane.**

Running Claude Code, Codex CLI, Gemini CLI, Cursor, and local Ollama models side by side?
Without a governance layer, autonomous agents quietly hallucinate unconfirmed assumptions, burn your expensive pay-as-you-go API credits while monthly subscriptions expire unused, and overwrite working code with no instant rollback.

**Weiyang AI** is a pure Node.js (`>=18`, **0 external npm dependencies**) control plane that sits in front of your local AI agents via **CLI**, **stdio MCP**, and a **dark-mode Chat + Live Canvas Web UI**.

[中文文档 (README.zh-CN.md)](./README.zh-CN.md)

---

## 6-Layer Governance Architecture

```mermaid
flowchart TD
  U[Developer / Cursor / Claude Code / Codex] --> L1[Layer 1: Ask-Before-Act Clarifier]
  L1 --> L2[Layer 2: Unknowns & Assumptions Ledger]
  L2 --> L3[Layer 3: Subscription Expiry-First Quota Router]
  L3 --> L4[Layer 4: Shadow Git Pre-Edit Guard & Rollback]
  L4 --> L5[Layer 5: Remote Approval Inbox & Webhook Bridge]
  L5 --> L6[Layer 6: Stdio MCP Server & Live Canvas UI]
```

| Layer | Module | Problem Solved |
| --- | --- | --- |
| **1. Ask-Before-Act** | `src/clarifier.mjs` | Blocks vague or high-risk prompts (`deploy`, `delete`, `auth`) before agents burn tokens guessing. |
| **2. Unknowns Ledger** | `src/unknowns.mjs` | Records unconfirmed assumptions in append-only JSONL until explicitly resolved. |
| **3. Expiry-First Router** | `src/subscription-router.mjs` | Ranks monthly/weekly subscriptions by `remainingPct / hoursToReset` so expiring quota burns before pay-as-you-go APIs. |
| **4. Shadow Git Guard** | `src/guard.mjs` | Captures non-destructive Git refs (`refs/weiyang-shadow/*`) before edits and enforces confirmed rollback. |
| **5. Approval Inbox** | `src/inbox.mjs` | Queues human-in-the-loop decisions locally with optional Slack / Discord / Telegram / Feishu webhook push. |
| **6. MCP & Live Canvas** | `src/mcp.mjs`, `src/dashboard.mjs` | Exposes 5 standard MCP tools to Cursor & Claude Code plus a local loopback dark-mode dashboard. |

---

## Comparison

| Capability | Weiyang AI | PraisonAI / CrewAI | Raw CLI Agents |
| --- | --- | --- | --- |
| External Dependencies | **0 (Pure Node.js stdlib)** | Heavy Python / pip stack | Varies |
| Subscription Expiry Quota Router | **Built-in** | No | No |
| Ask-Before-Act Clarity Gate | **Built-in** | Prompt-only | No |
| Shadow Git Pre-Edit Rollback | **Built-in** | No | Manual `git` |
| Native stdio MCP + `connect` | **Built-in (5 tools)** | Plugin / extra setup | Client only |
| Local-First Privacy (Loopback) | **100% Local** | Often cloud-coupled | Mixed |

---

## 30-Second Zero-Install Quick Start

Run directly with `npx` (requires Node.js `>=18`):

```bash
# 1. Inspect detected local AI CLIs (claude, codex, agy, gemini, ollama, rtk, git)
npx github:soldierking04d/weiyang-ai doctor

# 2. Screen a prompt before dispatching to an agent
npx github:soldierking04d/weiyang-ai clarify "refactor auth and deploy to production"

# 3. Preview subscription expiry-first burn ranking
npx github:soldierking04d/weiyang-ai route

# 4. Dry-run MCP injection for Cursor & Claude Code
npx github:soldierking04d/weiyang-ai connect --target all --dry-run

# 5. Launch the dark-mode Chat + Live Canvas Control Plane
npx github:soldierking04d/weiyang-ai ui --port 8390
```

Or clone and run tests locally:

```bash
npm test
```

---

## Ecosystem

- Companion single-session agent toolkit: [one-session-agent](https://github.com/soldierking04d/one-session-agent)

---

## Disclaimer & Compliance

Weiyang AI runs strictly on your local machine (`127.0.0.1` loopback by default) and stores state under `~/.weiyang-ai/`. Webhook notifications are opt-in and only dispatched to URLs you explicitly provide via environment variables (`SLACK_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL`, `TELEGRAM_WEBHOOK_URL`, `FEISHU_WEBHOOK_URL`, `WEIYANG_WEBHOOK_URL`). Always review AI-generated diffs before committing or deploying to production.

Licensed under the [MIT License](./LICENSE).
