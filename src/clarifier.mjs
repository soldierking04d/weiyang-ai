const HIGH_RISK_RE = /(?:delete|drop|rm\s+-rf|production|prod|deploy|migration|rollback|billing|payment|auth|password|secret|删除|清空|上线|生产|回滚|支付|权限|迁移)/i;
const VAGUE_ACTION_RE = /(?:optimize|improve|fix|refactor|build|create|upgrade|make it better|优化|改进|重构|做个|搞一个|修复一下|升级)/i;
const HAS_ACCEPTANCE_RE = /(?:test|assert|criteria|acceptance|must|should|return|output|schema|验收|标准|必须|输出|测试|指标)/i;
const HAS_SCOPE_RE = /(?:file|path|dir|module|endpoint|api|table|component|src\/|文件|目录|模块|接口|表|组件)/i;

export function clarifyRequirement({title = '', description = '', message = '', skipClarify = false} = {}) {
  const combined = [title, description, message].map((s) => String(s || '').trim()).filter(Boolean).join('\n');
  if (!combined) {
    return {
      needsClarification: true,
      score: 0,
      riskLevel: 'high',
      reasons: ['Requirement input is empty.'],
      questions: [
        {
          id: 'q-goal',
          question: 'What concrete deliverable or behavior change do you want?',
          options: ['Code change with unit tests', 'Architecture or plan only', 'Bug fix with repro test'],
        },
      ],
    };
  }

  if (skipClarify) {
    return {
      needsClarification: false,
      score: 100,
      riskLevel: HIGH_RISK_RE.test(combined) ? 'high' : 'low',
      reasons: ['Clarification explicitly bypassed.'],
      questions: [],
    };
  }

  const reasons = [];
  const questions = [];
  let score = 100;

  const isHighRisk = HIGH_RISK_RE.test(combined);
  const isVague = VAGUE_ACTION_RE.test(combined) && combined.length < 140;
  const hasScope = HAS_SCOPE_RE.test(combined);
  const hasAcceptance = HAS_ACCEPTANCE_RE.test(combined);

  if (combined.length < 24) {
    score -= 35;
    reasons.push('Prompt is too short to infer boundaries safely.');
  }
  if (!hasScope) {
    score -= 25;
    reasons.push('Target files, modules, or boundaries are unspecified.');
    questions.push({
      id: 'q-scope',
      question: 'Which files, modules, or boundaries are in scope (and what must stay untouched)?',
      options: ['Current module only (minimal diff)', 'Include related tests & docs', 'Full cross-module refactor'],
    });
  }
  if (!hasAcceptance) {
    score -= 20;
    reasons.push('Acceptance criteria or verification command is missing.');
    questions.push({
      id: 'q-acceptance',
      question: 'How should completion be verified before marking DONE?',
      options: ['Pass existing + new unit tests', 'CLI smoke test & syntax check', 'Manual review of diff only'],
    });
  }
  if (isHighRisk) {
    score -= 20;
    reasons.push('High-risk keywords detected (deployment, deletion, auth, or production impact).');
    questions.push({
      id: 'q-risk',
      question: 'High-risk operation detected. Should a Shadow Git checkpoint be created first?',
      options: ['Yes, create Shadow Git checkpoint before editing', 'Dry-run / plan only first', 'Proceed directly in sandbox'],
    });
  }
  if (isVague && questions.length === 0) {
    score -= 15;
    reasons.push('Request uses broad action verbs without concrete constraints.');
    questions.push({
      id: 'q-priority',
      question: 'What is the #1 optimization target?',
      options: ['Correctness & reliability', 'Latency / performance', 'Code readability & maintainability'],
    });
  }

  score = Math.max(0, Math.min(100, score));
  const needsClarification = score < 75 || (isHighRisk && !hasAcceptance);

  return {
    needsClarification,
    score,
    riskLevel: isHighRisk ? 'high' : score < 60 ? 'medium' : 'low',
    reasons,
    questions: questions.slice(0, 3),
  };
}
