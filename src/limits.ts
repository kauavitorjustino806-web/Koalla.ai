export type PlanId = 'baby' | 'vip' | 'super';
export type ReasoningLevel = 'low' | 'medium' | 'high';
export type ModelKind = 'lite' | 'get' | 'brain';

export interface PlanConfig {
  nome: string;
  preco: number;
  precoLabel: string;
  get: number;
  brain: number;
  prefs: number;
  pins: number;
  files: number;
}

export interface UsageState {
  getPct: number;
  brainPct: number;
  getExhaustedAt: number | null;
  brainExhaustedAt: number | null;
  getWarned: boolean;
  brainWarned: boolean;
}

export const PLANOS: Record<PlanId, PlanConfig> = {
  baby:  { nome: 'Koalla Baby',  preco: 0,     precoLabel: 'R$ 0,00',  get: 230,      brain: 230,      prefs: 25, pins: 5,  files: 4  },
  vip:   { nome: 'Koalla Vip',   preco: 39.99, precoLabel: 'R$ 39,99', get: 650,      brain: 650,      prefs: 35, pins: 10, files: 6  },
  super: { nome: 'Koalla Super', preco: 69.99, precoLabel: 'R$ 69,99', get: Infinity, brain: Infinity, prefs: 85, pins: 25, files: 10 },
};

export const PLAN_PRICING = {
  baby: {
    monthly: 'R$ 0,00',
    annual: 'R$ 0,00',
    originalAnnual: null,
  },
  vip: {
    monthly: 'R$ 39,99',
    annual: 'R$ 441,49',
    originalAnnual: 'R$ 479,88',
  },
  super: {
    monthly: 'R$ 69,99',
    annual: 'R$ 755,89',
    originalAnnual: 'R$ 839,88',
  },
} as const;

export const PLAN_MSG_LIMITS: Record<PlanId, { get: number | null; brain: number | null }> = {
  baby:  { get: 230,  brain: 230  },
  vip:   { get: 650,  brain: 650  },
  super: { get: null, brain: null },
};

export const PLAN_FILE_LIMITS: Record<PlanId, number> = {
  baby: 4,
  vip: 6,
  super: 10,
};

export const USAGE_COSTS: Record<'get' | 'brain', Record<ReasoningLevel, number>> = {
  get:   { low: 1,   medium: 1.5, high: 2   },
  brain: { low: 1.9, medium: 2.1, high: 2.6 },
};

export const USAGE_WARN_PCT = 17.5;

export function getRenewalMs(plan: PlanId): number {
  return plan === 'vip' ? ((1 * 60 + 35) * 60 * 1000) : (3 * 60 * 60 * 1000);
}

export function messageCostPercent(
  plan: PlanId,
  kind: ModelKind,
  reasoning: ReasoningLevel
): number {
  if (kind === 'lite') return 0;
  if (PLAN_MSG_LIMITS[plan][kind] == null) return 0;
  return USAGE_COSTS[kind][reasoning];
}

export function remainingPct(plan: PlanId, kind: ModelKind, state: UsageState): number {
  if (kind === 'lite') return Infinity;
  if (PLAN_MSG_LIMITS[plan][kind] == null) return Infinity;
  const used = kind === 'brain' ? state.brainPct : state.getPct;
  return Math.round(Math.max(0, 100 - (used || 0)) * 1000) / 1000;
}

export function canSendWithKind(plan: PlanId, kind: ModelKind, state: UsageState): boolean {
  if (kind === 'lite') return true;
  if (PLAN_MSG_LIMITS[plan][kind] == null) return true;
  return remainingPct(plan, kind, state) > 1e-9;
}

export function applyModelUsage(
  plan: PlanId,
  kind: ModelKind,
  reasoning: ReasoningLevel,
  state: UsageState,
  now = Date.now()
): { allowed: boolean; nextState: UsageState; justExhausted: boolean; hitWarn: boolean } {
  if (!canSendWithKind(plan, kind, state)) {
    return { allowed: false, nextState: { ...state }, justExhausted: false, hitWarn: false };
  }
  if (kind === 'lite' || PLAN_MSG_LIMITS[plan][kind] == null) {
    return { allowed: true, nextState: { ...state }, justExhausted: false, hitWarn: false };
  }

  const nextState: UsageState = { ...state };
  const pctKey = kind === 'brain' ? 'brainPct' : 'getPct';
  const exKey = kind === 'brain' ? 'brainExhaustedAt' : 'getExhaustedAt';
  const warnKey = kind === 'brain' ? 'brainWarned' : 'getWarned';

  const cost = messageCostPercent(plan, kind, reasoning);
  nextState[pctKey] = Math.round(Math.min(100, (nextState[pctKey] || 0) + cost) * 1000) / 1000;
  const rem = Math.round(Math.max(0, 100 - nextState[pctKey]) * 1000) / 1000;

  let hitWarn = false;
  if (rem <= USAGE_WARN_PCT && rem > 0 && !nextState[warnKey]) {
    nextState[warnKey] = true;
    hitWarn = true;
  }

  let justExhausted = false;
  if (nextState[pctKey] >= 100 - 1e-9) {
    nextState[pctKey] = 100;
    if (!nextState[exKey]) nextState[exKey] = now;
    justExhausted = true;
  }

  return { allowed: true, nextState, justExhausted, hitWarn };
}
