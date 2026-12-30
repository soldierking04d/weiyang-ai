# 卫鞅 AI (`weiyang-ai`)

> **零依赖、纯本地的多 AI 协同治理、包月临期烧额路由、Shadow Git 改前防爆盾与 MCP 控制面。**

当你同时混用 Claude Code、Codex CLI、Gemini CLI、Cursor 和本地 Ollama 时，最容易踩的 3 个坑：
1. **AI 没问清边界就直接动手**：把未确认的假设悄悄写成代码，返工成本极高。
2. **昂贵的按量 API 先被烧光，包月额度却白白过期**：缺乏按重置倒计时排序的额度路由器。
3. **改坏工作区难以一键撤回**：缺少非侵入式的改前影子存档与强制二次确认回滚。

**Weiyang AI** 采用纯 Node.js（`>=18`，**0 外部 npm 依赖**）构建，通过 **CLI**、**标准 stdio MCP** 和 **暗黑极客风 Chat + Live Canvas 本地画布** 为所有本地 Agent 提供统一治理底座。

[English Documentation (README.md)](./README.md)

---

## 六层治理架构

```mermaid
flowchart TD
  U[开发者 / Cursor / Claude Code / Codex] --> L1[第 1 层：动手前需求反问澄清门禁]
  L1 --> L2[第 2 层：未知与脑补假设台账 Unknowns]
  L2 --> L3[第 3 层：包月临期优先烧额路由器]
  L3 --> L4[第 4 层：Shadow Git 改前存档与安全回滚]
  L4 --> L5[第 5 层：远程待拍板审批箱与多渠道 Webhook]
  L5 --> L6[第 6 层：零依赖 Stdio MCP 与实时画布 UI]
```

| 架构层级 | 核心模块 | 解决的核心痛点 |
| --- | --- | --- |
| **1. 动手前反问门禁** | `src/clarifier.mjs` | 在派工前拦截模糊需求与高危操作（删除、上线、权限、支付等），输出聚焦反问。 |
| **2. 未知假设台账** | `src/unknowns.mjs` | 用追加式 JSONL 记录所有未确认假设，杜绝 Agent 静默脑补。 |
| **3. 临期优先烧额路由** | `src/subscription-router.mjs` | 按 `剩余额度 / 距重置小时数` 动态评分，优先消耗临期包月额度、保护按量 API。 |
| **4. Shadow Git 防爆盾** | `src/guard.mjs` | 改代码前写入 `refs/weiyang-shadow/*` 影子引用，回滚强制要求显式二次确认。 |
| **5. 远程待拍板审批箱** | `src/inbox.mjs` | 本地持久化待拍板事项，可选推送至 Slack / Discord / Telegram / 飞书 Webhook。 |
| **6. MCP 与实时画布** | `src/mcp.mjs`, `src/dashboard.mjs` | 向 Cursor / Claude Code 暴露 5 个标准 MCP 工具，并自带本机回环暗黑控制面板。 |

---

## 方案对比

| 能力维度 | Weiyang AI | PraisonAI / CrewAI | 裸跑原生 CLI |
| --- | --- | --- | --- |
| 外部依赖体积 | **0 依赖（纯 Node.js 标准库）** | 较重 Python 依赖栈 | 各异 |
| 包月临期优先烧额路由 | **原生内置** | 无 | 无 |
| 动手前需求澄清门禁 | **原生内置** | 仅靠 Prompt 约束 | 无 |
| Shadow Git 改前防爆回滚 | **原生内置** | 无 | 需手动 `git` |
| 原生 stdio MCP + 一键 `connect` | **内置 5 大工具** | 需额外插件配置 | 仅作客户端 |
| 本地隐私边界 | **100% 本地回环运行** | 常耦合云端 | 参差不齐 |

---

## 30 秒零安装极速体验

直接通过 `npx` 运行（需 Node.js `>=18`）：

```bash
# 1. 一键体检本机 AI CLI 环境（claude, codex, agy, gemini, ollama, rtk, git）
npx github:soldierking04d/weiyang-ai doctor

# 2. 对模糊/高危需求执行动手前边界检测
npx github:soldierking04d/weiyang-ai clarify "重构登录鉴权并发布到生产环境"

# 3. 查看包月临期优先烧额榜
npx github:soldierking04d/weiyang-ai route

# 4. 预演向 Cursor 与 Claude Code 注入 MCP 配置（不改写文件）
npx github:soldierking04d/weiyang-ai connect --target all --dry-run

# 5. 启动本地暗黑极客风 Chat + Live Canvas 控制面板
npx github:soldierking04d/weiyang-ai ui --port 8390
```

本地克隆后运行全部测试：

```bash
npm test
```

---

## 生态联动

- 单会话极简 Agent 协作工具：[one-session-agent](https://github.com/soldierking04d/one-session-agent)

---

## 合规与免责声明

Weiyang AI 默认仅绑定本机回环地址（`127.0.0.1`），所有运行数据仅保存在本机 `~/.weiyang-ai/` 目录。Webhook 推送默认关闭，仅在用户显式配置环境变量（`SLACK_WEBHOOK_URL`、`DISCORD_WEBHOOK_URL`、`TELEGRAM_WEBHOOK_URL`、`FEISHU_WEBHOOK_URL`、`WEIYANG_WEBHOOK_URL`）且主动触发时发送。任何 AI 生成的代码改动在合并或发布生产前均需由开发者人工复核。

基于 [MIT License](./LICENSE) 开源。
