import type { AppState, FixedAccount, FutureIncomeEntry } from "../types";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(value: number): string {
  return brl.format(value);
}

/** Parte visível do e-mail na interface (antes do @). */
export function emailDisplayLabel(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return email.trim();
  return email.slice(0, at).trim();
}

export function parseMoney(input: string): number {
  let s = input.replace(/\s/g, "");
  if (!s) return 0;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma) {
    s = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function isInMonth(isoDate: string, key: string): boolean {
  return isoDate.slice(0, 7) === key;
}

/**
 * Converte data ISO `YYYY-MM-DD` (ou string com prefixo) para **DD/MM/AAAA**.
 */
export function formatDateBr(iso: string): string {
  if (!iso) return "";
  const base = iso.length >= 10 ? iso.slice(0, 10) : iso;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) return iso;
  const d = new Date(base + "T12:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = String(d.getFullYear());
  return `${day}/${month}/${year}`;
}

/**
 * Interpreta `DD/MM/AAAA` (com ou sem zeros à esquerda) e devolve `YYYY-MM-DD`, ou `null` se inválido.
 */
export function parseDateBrToIso(input: string): string | null {
  const s = input.trim().replace(/\s/g, "");
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Só dígitos (máx. 8) formatados como DD/MM/AAAA enquanto digita. */
export function digitsToDateBrDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Mês civil anterior a `ym` (`YYYY-MM`). */
export function prevMonthKey(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Primeiro dia do mês em `YYYY-MM-DD`. */
export function isoFirstDayOfMonth(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  return `${ym}-01`;
}

function futureIncomeAmount(e: { amount?: unknown }): number {
  const n = typeof e.amount === "number" ? e.amount : Number(e.amount);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Soma de entradas futuras **pendentes** (`received` falso) com data prevista no mês `ym`. */
export function sumPendingFutureIncomesForMonth(state: AppState, ym: string): number {
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  let sum = 0;
  for (const e of state.futureIncomes) {
    if (e.received) continue;
    const d = e.expectedDate?.trim();
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    if (!isInMonth(d, ym)) continue;
    sum += futureIncomeAmount(e);
  }
  return sum;
}

/**
 * Total ainda a receber: todas as entradas futuras não marcadas como recebidas.
 * Usado no cartão «A receber» da tela principal (não depende da aba do mês).
 */
export function sumAllPendingFutureIncomes(state: AppState): number {
  let sum = 0;
  for (const e of state.futureIncomes) {
    if (e.received) continue;
    sum += futureIncomeAmount(e);
  }
  return sum;
}

/** Soma de todos os tetos (`budgetLimit`) nas contas variáveis e recorrentes. */
export function sumVariableBudgetLimitsTotal(state: AppState): number {
  const sum = (accounts: { budgetLimit?: number }[]) =>
    accounts.reduce((acc, v) => {
      const lim = v.budgetLimit;
      if (lim == null || lim <= 0) return acc;
      return acc + lim;
    }, 0);
  return sum(state.variableAccounts) + sum(state.recurringAccounts);
}

export type BudgetAccountStat = {
  id: string;
  name: string;
  kind: "variable" | "recurring";
  /** Teto mensal (0 = sem teto). */
  budget: number;
  /** Gasto do mês que realmente está no fluxo (lançamento vinculado existente). */
  spent: number;
  /** Parte do gasto devolvida ao saldo na projeção: min(gasto, teto). Sem teto = 0. */
  refund: number;
  /** Quanto ainda falta gastar do teto: max(0, teto − gasto). */
  remaining: number;
};

/**
 * Por conta variável/recorrente: teto, gasto do mês no fluxo, parcela devolvida e saldo do teto.
 * Só conta gasto que tem lançamento de saída vinculado no mês (o que de fato saiu do saldo).
 */
export function computeVariableBudgetStats(state: AppState, ym: string): BudgetAccountStat[] {
  if (!/^\d{4}-\d{2}$/.test(ym)) return [];
  const expenseById = new Map<string, number>();
  for (const m of state.movements) {
    if (m.kind === "expense" && isInMonth(m.date, ym)) expenseById.set(m.id, m.amount);
  }
  const stat = (
    acc: { id: string; name: string; budgetLimit?: number; spends?: { linkedMovementId?: string }[] },
    kind: "variable" | "recurring",
  ): BudgetAccountStat => {
    const budget = acc.budgetLimit != null && acc.budgetLimit > 0 ? acc.budgetLimit : 0;
    let spent = 0;
    for (const sp of acc.spends ?? []) {
      const mid = sp.linkedMovementId;
      if (mid && expenseById.has(mid)) spent += expenseById.get(mid)!;
    }
    return {
      id: acc.id,
      name: acc.name,
      kind,
      budget,
      spent,
      refund: budget > 0 ? Math.min(spent, budget) : 0,
      remaining: budget > 0 ? Math.max(0, budget - spent) : 0,
    };
  };
  return [
    ...state.variableAccounts.map((a) => stat(a, "variable")),
    ...state.recurringAccounts.map((a) => stat(a, "recurring")),
  ];
}

/** Soma do que ainda falta gastar dos tetos no mês (por conta: max(0, teto − gasto)). */
export function sumVariableBudgetPendingForMonth(state: AppState, ym: string): number {
  return computeVariableBudgetStats(state, ym).reduce((a, s) => a + s.remaining, 0);
}

/**
 * Parcela dos gastos de contas variáveis/recorrentes devolvida ao saldo na projeção:
 * por conta, min(gasto, teto). O excedente acima do teto fica descontado e gastos sem teto
 * ou lançados direto no fluxo (sem conta) nunca são devolvidos.
 */
export function sumVariableExpenseMovementsForMonth(state: AppState, ym: string): number {
  return computeVariableBudgetStats(state, ym).reduce((a, s) => a + s.refund, 0);
}

/** Último dia do mês `ym` (YYYY-MM) em ISO. */
function lastDayOfMonthIso(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y!, m!, 0).getDate();
  return `${ym}-${String(d).padStart(2, "0")}`;
}

/**
 * Entradas futuras pendentes separadas para a projeção do mês `ym`:
 * - `inScope`: sem data prevista ou prevista até o fim do mês (inclui as atrasadas);
 * - `later`: previstas para meses seguintes (não entram na projeção deste mês).
 */
export function splitPendingFutureForMonth(
  state: AppState,
  ym: string,
): { inScope: FutureIncomeEntry[]; later: FutureIncomeEntry[] } {
  const limit = /^\d{4}-\d{2}$/.test(ym) ? lastDayOfMonthIso(ym) : "";
  const inScope: FutureIncomeEntry[] = [];
  const later: FutureIncomeEntry[] = [];
  for (const e of state.futureIncomes) {
    if (e.received || futureIncomeAmount(e) <= 0) continue;
    const d = e.expectedDate?.trim();
    if (!d || !limit || d.slice(0, 10) <= limit) inScope.push(e);
    else later.push(e);
  }
  return { inScope, later };
}

/**
 * Conta fixa já paga no mês `ym`: existe saída "fixa" no fluxo naquele mês
 * (vinculada à conta, ou com o mesmo nome). Não depende da marca `inFlow`, que é só do mês atual.
 */
export function isFixedPaidInMonth(state: AppState, acc: FixedAccount, ym: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(ym)) return false;
  return state.movements.some(
    (m) =>
      m.kind === "expense" &&
      isInMonth(m.date, ym) &&
      (m.id === acc.linkedMovementId || (m.nature === "fixed" && m.title === acc.name)),
  );
}
function projectedMonthBalanceShared(state: AppState, ym: string) {
  const balance = computeMonthDashboardBalance(state, ym);
  const variableExpenseInFlow = sumVariableExpenseMovementsForMonth(state, ym);
  const balanceWithoutVariableFlow = balance + variableExpenseInFlow;
  // Todas as entradas futuras ainda não recebidas (igual ao cartão «A receber»).
  const pendingFuture = splitPendingFutureForMonth(state, ym).inScope.reduce(
    (a, e) => a + futureIncomeAmount(e),
    0,
  );
  const fixedPlannedPending = state.fixedAccounts.reduce((a, x) => {
    if (isFixedPaidInMonth(state, x, ym)) return a;
    return a + x.monthlyAmount;
  }, 0);
  return balanceWithoutVariableFlow + pendingFuture - fixedPlannedPending;
}

/**
 * Projeção planeada: quanto sobraria no fim do mês com 100% dos tetos
 * e somando todas as entradas futuras pendentes («A receber»).
 * - O saldo do painel inclui todos os lançamentos do fluxo; aqui devolve-se o efeito dos variáveis no fluxo
 *   e subtraem-se os tetos, para não contar variável duas vezes.
 */
export function computeProjectedMonthBalance(state: AppState, ym: string): number {
  return projectedMonthBalanceShared(state, ym) - sumVariableBudgetLimitsTotal(state);
}

/** Saldo do painel (entradas − fluxo − mercado − combustível), igual ao card Início. */
export function computeMonthDashboardBalance(state: AppState, ym: string): number {
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  let income = 0;
  let expenseFlow = 0;
  for (const m of state.movements) {
    if (!isInMonth(m.date, ym)) continue;
    if (m.kind === "income") income += m.amount;
    else expenseFlow += m.amount;
  }
  let market = 0;
  let fuel = 0;
  for (const s of state.supermarket) {
    if (isInMonth(s.date, ym)) market += s.amount;
  }
  for (const f of state.fuel) {
    if (isInMonth(f.date, ym)) fuel += f.total;
  }
  return income - (expenseFlow + market + fuel);
}

export type ProjectionDetailItem = { label: string; amount: number; hint?: string };

export type ProjectionBreakdown = {
  /** Entradas do mês (fluxo). */
  income: number;
  /** Saídas do fluxo no mês (inclui variáveis e fixas já lançadas). */
  expenseFlow: number;
  /** Saídas do fluxo agrupadas pela origem (conta fixa, variável, recorrente ou direto). */
  expenseFlowItems: ProjectionDetailItem[];
  market: number;
  fuel: number;
  /** Saldo do painel = income − (expenseFlow + market + fuel). */
  balance: number;
  /** Saídas variáveis no fluxo que são devolvidas ao saldo (substituídas pelos tetos). */
  variableInFlow: number;
  /** Lançamentos que compõem `variableInFlow`, agrupados por conta (mercado, combustível…). */
  variableInFlowItems: ProjectionDetailItem[];
  pendingFutureItems: ProjectionDetailItem[];
  pendingFutureTotal: number;
  /** Entradas previstas para meses seguintes: não entram na projeção deste mês. */
  pendingFutureLaterItems: ProjectionDetailItem[];
  pendingFutureLaterTotal: number;
  fixedPendingItems: ProjectionDetailItem[];
  /** Contas fixas já pagas no mês (só informativo). */
  fixedPaidItems: ProjectionDetailItem[];
  fixedPendingTotal: number;
  budgetItems: ProjectionDetailItem[];
  budgetTotal: number;
  total: number;
};

/** Mesma conta de {@link computeProjectedMonthBalance}, mas devolvendo cada parcela. */
export function computeProjectionBreakdown(state: AppState, ym: string): ProjectionBreakdown {
  let income = 0;
  let expenseFlow = 0;
  if (/^\d{4}-\d{2}$/.test(ym)) {
    for (const m of state.movements) {
      if (!isInMonth(m.date, ym)) continue;
      if (m.kind === "income") income += m.amount;
      else expenseFlow += m.amount;
    }
  }
  let market = 0;
  for (const s of state.supermarket) if (isInMonth(s.date, ym)) market += s.amount;
  let fuel = 0;
  for (const f of state.fuel) if (isInMonth(f.date, ym)) fuel += f.total;
  const balance = income - (expenseFlow + market + fuel);
  const variableInFlow = sumVariableExpenseMovementsForMonth(state, ym);

  // Saídas do fluxo agrupadas pela origem (conta fixa / variável / recorrente / lançamento direto).
  const groupByMovementId = new Map<string, string>();
  for (const x of state.fixedAccounts) {
    if (x.linkedMovementId) groupByMovementId.set(x.linkedMovementId, `Fixa · ${x.name}`);
  }
  const linkSpend = (sp: { amount: number; title: string; date: string; linkedMovementId?: string }, label: string) => {
    if (sp.linkedMovementId) {
      groupByMovementId.set(sp.linkedMovementId, label);
      return;
    }
    // Dados antigos sem vínculo: procura o lançamento equivalente no fluxo.
    const hit = state.movements.find(
      (m) =>
        m.kind === "expense" &&
        m.nature === "variable" &&
        !groupByMovementId.has(m.id) &&
        m.amount === sp.amount &&
        m.title === sp.title &&
        m.date === sp.date,
    );
    if (hit) groupByMovementId.set(hit.id, label);
  };
  for (const acc of state.variableAccounts) {
    for (const sp of acc.spends ?? []) linkSpend(sp, `Variável · ${acc.name}`);
  }
  for (const acc of state.recurringAccounts) {
    for (const sp of acc.spends ?? []) linkSpend(sp, `Recorrente · ${acc.name}`);
  }

  // Parcela devolvida ao saldo, por conta (mercado, combustível…): min(gasto, teto).
  const budgetStats = computeVariableBudgetStats(state, ym);
  const variableInFlowItems: ProjectionDetailItem[] = budgetStats
    .filter((s) => s.spent > 0)
    .map((s) => ({
      label: `${s.kind === "variable" ? "Variável" : "Recorrente"} · ${s.name}`,
      amount: s.refund,
      hint:
        s.budget <= 0
          ? `gasto ${formatBRL(s.spent)}, sem teto: não é devolvido`
          : s.spent > s.budget
            ? `gasto ${formatBRL(s.spent)} passou do teto ${formatBRL(s.budget)}: devolve só o teto`
            : `gasto ${formatBRL(s.spent)} de teto ${formatBRL(s.budget)}`,
    }))
    .sort((a, b) => b.amount - a.amount);
  const flowGroups = new Map<string, { amount: number; count: number }>();
  for (const m of state.movements) {
    if (m.kind !== "expense" || !isInMonth(m.date, ym)) continue;
    const label = groupByMovementId.get(m.id) ?? "Saídas lançadas direto no fluxo";
    const g = flowGroups.get(label) ?? { amount: 0, count: 0 };
    g.amount += m.amount;
    g.count += 1;
    flowGroups.set(label, g);
  }
  const expenseFlowItems: ProjectionDetailItem[] = [...flowGroups.entries()]
    .map(([label, g]) => ({
      label,
      amount: g.amount,
      hint: `${g.count} lançamento${g.count === 1 ? "" : "s"}`,
    }))
    .sort((a, b) => b.amount - a.amount);

  const todayIso = todayIsoLocal();
  const futureSplit = splitPendingFutureForMonth(state, ym);
  const toFutureItem = (e: FutureIncomeEntry): ProjectionDetailItem => ({
    label: e.title?.trim() || "Entrada futura",
    amount: futureIncomeAmount(e),
    hint: !e.expectedDate
      ? "sem data prevista"
      : e.expectedDate < todayIso
        ? `ATRASADA · prevista ${formatDateBr(e.expectedDate)}`
        : `prevista ${formatDateBr(e.expectedDate)}`,
  });
  const pendingFutureItems = futureSplit.inScope.map(toFutureItem);
  const pendingFutureTotal = pendingFutureItems.reduce((a, i) => a + i.amount, 0);
  const pendingFutureLaterItems = futureSplit.later.map(toFutureItem);
  const pendingFutureLaterTotal = pendingFutureLaterItems.reduce((a, i) => a + i.amount, 0);

  const fixedPendingItems: ProjectionDetailItem[] = state.fixedAccounts
    .filter((x) => !isFixedPaidInMonth(state, x, ym))
    .map((x) => ({ label: x.name, amount: x.monthlyAmount }));
  const fixedPaidItems: ProjectionDetailItem[] = state.fixedAccounts
    .filter((x) => isFixedPaidInMonth(state, x, ym))
    .map((x) => ({ label: x.name, amount: x.monthlyAmount, hint: "já paga no mês" }));
  const fixedPendingTotal = fixedPendingItems.reduce((a, i) => a + i.amount, 0);

  const budgetItems: ProjectionDetailItem[] = budgetStats
    .filter((s) => s.budget > 0)
    .map((s) => ({
      label: s.name,
      amount: s.budget,
      hint: `${s.kind === "variable" ? "variável" : "recorrente"} · já gasto ${formatBRL(s.spent)}`,
    }));  const budgetTotal = budgetItems.reduce((a, i) => a + i.amount, 0);

  const total = balance + variableInFlow + pendingFutureTotal - fixedPendingTotal - budgetTotal;
  return {
    income,
    expenseFlow,
    expenseFlowItems,
    market,
    fuel,
    balance,
    variableInFlow,
    variableInFlowItems,
    pendingFutureItems,
    pendingFutureTotal,
    pendingFutureLaterItems,
    pendingFutureLaterTotal,
    fixedPendingItems,
    fixedPaidItems,
    fixedPendingTotal,
    budgetItems,
    budgetTotal,
    total,
  };
}

/** Título padrão de gasto variável (mesmo padrão da tela Contas). */
export function variableSpendTitleForDate(isoDate: string): string {
  return `Gasto em ${formatDateBr(isoDate)}`;
}

/** Quantidade de lançamentos com data no mês `ym` (YYYY-MM): fluxo, mercado, combustível e gastos variáveis. */
export function countMonthEntries(state: AppState, ym: string): number {
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  let n = 0;
  for (const m of state.movements) {
    if (isInMonth(m.date, ym)) n++;
  }
  for (const s of state.supermarket) {
    if (isInMonth(s.date, ym)) n++;
  }
  for (const f of state.fuel) {
    if (isInMonth(f.date, ym)) n++;
  }
  for (const a of state.variableAccounts) {
    for (const sp of a.spends ?? []) {
      if (isInMonth(sp.date, ym)) n++;
    }
  }
  for (const a of state.recurringAccounts) {
    for (const sp of a.spends ?? []) {
      if (isInMonth(sp.date, ym)) n++;
    }
  }
  return n;
}

/** Data em DD/MM/AAAA (alias de {@link formatDateBr}). */
export function formatShortDate(iso: string): string {
  return formatDateBr(iso);
}

/** `ym` no formato `YYYY-MM` — exibe o 1º dia do mês em DD/MM/AAAA. */
export function formatMonthLabelPt(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  return formatDateBr(`${ym}-01`);
}

/** Mês abreviado + ano para cabeçalho compacto (`YYYY-MM`). */
export function formatMonthHeadlinePt(ym: string): { month: string; year: string } {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return { month: "—", year: ym };
  const d = new Date(y, m - 1, 1);
  const raw = d.toLocaleDateString("pt-BR", { month: "short" });
  const month = raw.replace(/\.+$/, "").toUpperCase();
  return { month, year: String(y) };
}

/** Data de hoje (YYYY-MM-DD) no fuso local — `toISOString()` usa UTC e vira o dia à noite no Brasil. */
export function todayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}