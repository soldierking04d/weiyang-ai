export function rankSubscriptionPools(pools = [], {now = new Date()} = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  const list = Array.isArray(pools) ? pools : Object.entries(pools || {}).map(([id, v]) => ({id, ...(v || {})}));

  const scored = list.map((pool) => {
    const id = String(pool.id || pool.name || 'unknown-pool');
    const name = String(pool.name || pool.label || id);
    const provider = String(pool.provider || 'custom');
    const billingType = String(pool.billingType || 'subscription');
    const available = pool.available !== false && pool.exhausted !== true;
    const remainingPct = Math.max(0, Math.min(100, Number(pool.remainingPct ?? pool.remainingPercent ?? 100)));

    let hoursToReset = Number(pool.hoursToReset);
    if (!Number.isFinite(hoursToReset) && pool.resetAt) {
      const resetMs = Date.parse(String(pool.resetAt));
      if (Number.isFinite(resetMs)) {
        hoursToReset = Math.max(0.1, Number(((resetMs - nowMs) / 3_600_000).toFixed(2)));
      }
    }
    if (!Number.isFinite(hoursToReset)) {
      hoursToReset = billingType === 'subscription' ? 168 : 9999;
    }

    // Expiry-first burn score: subscriptions with high remaining quota & soonest reset score highest.
    let burnScore = 0;
    if (available && remainingPct > 0) {
      if (billingType === 'subscription') {
        burnScore = Number(((remainingPct * 100) / Math.max(1, hoursToReset)).toFixed(2));
      } else if (billingType === 'local') {
        burnScore = Number((remainingPct * 0.5).toFixed(2));
      } else {
        // pay-as-you-go API should be conserved behind expiring subscriptions
        burnScore = Number((remainingPct * 0.1).toFixed(2));
      }
    }

    let urgency = 'normal';
    let recommendation = 'standby';
    if (!available || remainingPct <= 0) {
      urgency = 'exhausted';
      recommendation = 'skip';
    } else if (billingType === 'subscription' && hoursToReset <= 24 && remainingPct >= 20) {
      urgency = 'critical';
      recommendation = 'burn_now';
    } else if (billingType === 'subscription' && hoursToReset <= 72 && remainingPct >= 40) {
      urgency = 'high';
      recommendation = 'prefer';
    } else if (billingType === 'payg') {
      urgency = 'low';
      recommendation = 'conserve_api';
    }

    return {
      id,
      name,
      provider,
      billingType,
      available,
      remainingPct,
      hoursToReset,
      burnScore,
      urgency,
      recommendation,
    };
  });

  scored.sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    return b.burnScore - a.burnScore || a.hoursToReset - b.hoursToReset;
  });

  const recommended = scored.find((p) => p.available && p.remainingPct > 0) || null;
  return {
    checkedAt: new Date(nowMs).toISOString(),
    recommendedPoolId: recommended?.id || null,
    recommendedReason: recommended
      ? `Prefer ${recommended.name} (${recommended.remainingPct}% left, resets in ${recommended.hoursToReset}h, score=${recommended.burnScore})`
      : 'No available pools',
    ranked: scored,
  };
}
