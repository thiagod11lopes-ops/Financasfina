import type { AppState } from "../types";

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

/** Soma do teto ainda pendente no mês (teto - gastos variáveis já lançados no fluxo). */
export function sumVariableBudgetPendingForMonth(state: AppState, ym: string): number {
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  return state.variableAccounts.reduce((acc, v) => {
    const lim = v.budgetLimit;
    if (lim == null || lim <= 0) return acc;
    const spent = (v.spends ?? []).reduce((s, sp) => {
      if (!isInMonth(sp.date, ym)) return s;
      if (sp.amount <= 0) return s;
      return s + sp.amount;
    }, 0);
    const pending = lim - spent;
    return acc + (pending > 0 ? pending : 0);
  }, 0);
}

/**
 * Soma das saídas no fluxo do mês `ym` que correspondem a gastos de **contas variáveis**:
 * `nature === "variable"` ou movimento referenciado por `VariableSpend.linkedMovementId` naquele mês.
 * Na projeção de saldo esses valores são **devolvidos** ao saldo base (só entram os tetos), para não
 * somar com os gastos reais já debitados no painel (evita duplicar).
 */
export function sumVariableExpenseMovementsForMonth(state: AppState, ym: string): number {
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  const movementIdsFromVariableSpends = new Set<string>();
  for (const acc of [...state.variableAccounts, ...state.recurringAccounts]) {
    for (const sp of acc.spends ?? []) {
      if (!isInMonth(sp.date, ym)) continue;
      const mid = sp.linkedMovementId;
      if (typeof mid === "string" && mid) movementIdsFromVariableSpends.add(mid);
    }
  }
  let sum = 0;
  for (const m of state.movements) {
    if (!isInMonth(m.date, ym)) continue;
    if (m.kind !== "expense") continue;
    if (m.nature === "variable" || movementIdsFromVariableSpends.has(m.id)) {
      sum += m.amount;
    }
  }
  return sum;
}

function projectedMonthBalanceShared(state: AppState, ym: string) {
  const balance = computeMonthDashboardBalance(state, ym);
  const variableExpenseInFlow = sumVariableExpenseMovementsForMonth(state, ym);
  const balanceWithoutVariableFlow = balance + variableExpenseInFlow;
  // Todas as entradas futuras ainda não recebidas (igual ao cartão «A receber»).
  const pendingFuture = sumAllPendingFutureIncomes(state);
  const fixedPlannedPending = state.fixedAccounts.reduce((a, x) => {
    if (x.inFlow) return a;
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
  fixedPendingItems: ProjectionDetailItem[];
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

  // Mesmos lançamentos que compõem `variableInFlow`, agrupados por conta (mercado, combustível…).
  const spendMovementIds = new Set<string>();
  for (const acc of [...state.variableAccounts, ...state.recurringAccounts]) {
    for (const sp of acc.spends ?? []) {
      if (isInMonth(sp.date, ym) && sp.linkedMovementId) spendMovementIds.add(sp.linkedMovementId);
    }
  }
  const variableGroups = new Map<string, { amount: number; count: number }>();
  for (const m of state.movements) {
    if (!isInMonth(m.date, ym) || m.kind !== "expense") continue;
    if (!(m.nature === "variable" || spendMovementIds.has(m.id))) continue;
    const label = groupByMovementId.get(m.id) ?? "Variável · sem conta vinculada";
    const g = variableGroups.get(label) ?? { amount: 0, count: 0 };
    g.amount += m.amount;
    g.count += 1;
    variableGroups.set(label, g);
  }
  const variableInFlowItems: ProjectionDetailItem[] = [...variableGroups.entries()]
    .map(([label, g]) => ({
      label,
      amount: g.amount,
      hint: `${g.count} lançamento${g.count === 1 ? "" : "s"}`,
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

  const pendingFutureItems: ProjectionDetailItem[] = state.futureIncomes
    .filter((e) => !e.received && futureIncomeAmount(e) > 0)
    .map((e) => ({
      label: e.title?.trim() || "Entrada futura",
      amount: futureIncomeAmount(e),
      hint: e.expectedDate ? `previsto ${formatDateBr(e.expectedDate)}` : "sem data prevista",
    }));
  const pendingFutureTotal = pendingFutureItems.reduce((a, i) => a + i.amount, 0);

  const fixedPendingItems: ProjectionDetailItem[] = state.fixedAccounts
    .filter((x) => !x.inFlow)
    .map((x) => ({ label: x.name, amount: x.monthlyAmount }));
  const fixedPendingTotal = fixedPendingItems.reduce((a, i) => a + i.amount, 0);

  const spentInMonth = (spends: { date: string; amount: number }[] | undefined) =>
    (spends ?? []).reduce((s, sp) => (isInMonth(sp.date, ym) ? s + sp.amount : s), 0);
  const budgetItems: ProjectionDetailItem[] = [
    ...state.variableAccounts.map((v) => ({
      label: v.name,
      amount: v.budgetLimit ?? 0,
      hint: `variável · já gasto ${formatBRL(spentInMonth(v.spends))}`,
    })),
    ...state.recurringAccounts.map((v) => ({
      label: v.name,
      amount: v.budgetLimit ?? 0,
      hint: `recorrente · já gasto ${formatBRL(spentInMonth(v.spends))}`,
    })),
  ].filter((i) => i.amount > 0);
  const budgetTotal = budgetItems.reduce((a, i) => a + i.amount, 0);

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
    fixedPendingItems,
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
