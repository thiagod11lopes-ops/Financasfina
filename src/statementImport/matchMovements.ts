import { buildExpenseAccountOptions } from "../components/expenseAccountPicker";
import type { AppState, Movement } from "../types";
import type { ParsedStatementLine, StatementDestination, StatementImportRow } from "./types";

function amountsEqual(a: number, b: number): boolean {
  return Math.abs(Math.abs(a) - Math.abs(b)) < 0.015;
}

/**
 * Entrada futura pendente que corresponde a uma entrada do extrato: mesmo valor.
 * Com vários candidatos, prefere o de descrição parecida e depois o de data prevista mais próxima.
 * `usedIds` evita baixar a mesma entrada futura duas vezes na mesma importação.
 */
export function findPendingFutureIncome(
  state: AppState,
  amount: number,
  title: string,
  date: string,
  usedIds: Set<string>,
): string | undefined {
  const candidates = state.futureIncomes.filter(
    (e) => !e.received && !usedIds.has(e.id) && amountsEqual(e.amount, amount),
  );
  if (candidates.length === 0) return undefined;
  const dist = (e: { expectedDate?: string }) => {
    if (!e.expectedDate || !date) return Number.MAX_SAFE_INTEGER;
    return Math.abs(new Date(e.expectedDate).getTime() - new Date(date).getTime());
  };
  const scored = candidates
    .map((e) => ({ e, same: sameEstablishment(e.title, title) ? 0 : 1, d: dist(e) }))
    .sort((a, b) => a.same - b.same || a.d - b.d);
  return scored[0]!.e.id;
}

function amountKey(amount: number): string {
  return Math.abs(amount).toFixed(2);
}

function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Escolhe destino com base no título e nas contas já configuradas no app. */
export function defaultDestination(line: ParsedStatementLine, state: AppState): StatementDestination {
  if (line.isIncome) return { kind: "income" };

  const title = normalizeTitle(line.title);
  const options = buildExpenseAccountOptions(state)
    .map((o) => ({
      ...o,
      needle: normalizeTitle(o.name),
    }))
    .filter((o) => o.needle.length >= 2)
    .sort((a, b) => b.needle.length - a.needle.length);

  for (const opt of options) {
    if (title.includes(opt.needle) || opt.needle.includes(title)) {
      return { kind: opt.kind, accountId: opt.target.accountId };
    }
  }

  if (/mercado|supermercado|carrefour|pao de acucar|assai|atacad/.test(title)) {
    const marketAcc = options.find((o) => /mercado|super/.test(o.needle));
    if (marketAcc) return { kind: marketAcc.kind, accountId: marketAcc.target.accountId };
  }

  if (/posto|combust|gasolina|etanol|shell|ipiranga|br mania|\bale\b/.test(title)) {
    const fuelAcc = options.find((o) => /combust|posto|gasolina|fuel/.test(o.needle));
    if (fuelAcc) return { kind: fuelAcc.kind, accountId: fuelAcc.target.accountId };
  }

  return { kind: "flow" };
}

type LaunchHit = {
  id: string;
  date: string;
  title: string;
  source: "movement" | "spend" | "market" | "fuel";
};

const GENERIC_TITLE_WORDS = new Set([
  "compra",
  "debito",
  "credito",
  "pix",
  "enviado",
  "recebido",
  "pagamento",
  "transferencia",
  "gasto",
  "lancamento",
  "conta",
  "fixa",
  "variavel",
  "recorrente",
  "loja",
  "mercado",
  "supermercado",
  "posto",
]);

function titleTokens(value: string): string[] {
  return normalizeTitle(value)
    .split(" ")
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !GENERIC_TITLE_WORDS.has(t));
}

/**
 * Mesmo estabelecimento: um título contém o outro, ou partilham uma palavra
 * relevante (ex.: "Assai Atacad" e "Assai Atacadista").
 */
export function sameEstablishment(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  const ta = titleTokens(a);
  const tb = new Set(titleTokens(b));
  return ta.some((t) => tb.has(t));
}

/** Índice por valor absoluto (e secundário por data+valor). */
function buildLaunchIndexes(state: AppState): {
  byAmount: Map<string, LaunchHit[]>;
  byDateAmount: Map<string, LaunchHit[]>;
} {
  const byAmount = new Map<string, LaunchHit[]>();
  const byDateAmount = new Map<string, LaunchHit[]>();

  const push = (date: string, amount: number, hit: Omit<LaunchHit, "date">) => {
    if (!(amount > 0)) return;
    const full: LaunchHit = { ...hit, date: date || "" };    const aKey = amountKey(amount);
    const aList = byAmount.get(aKey) ?? [];
    aList.push(full);
    byAmount.set(aKey, aList);

    if (date) {
      const dKey = `${date}|${aKey}`;
      const dList = byDateAmount.get(dKey) ?? [];
      dList.push(full);
      byDateAmount.set(dKey, dList);
    }
  };

  for (const m of state.movements) {
    push(m.date, m.amount, { id: m.id, title: m.title, source: "movement" });
  }
  for (const acc of state.variableAccounts) {
    for (const s of acc.spends ?? []) {
      push(s.date, s.amount, { id: s.id, title: s.title || acc.name, source: "spend" });
    }
  }
  for (const acc of state.recurringAccounts) {
    for (const s of acc.spends ?? []) {
      push(s.date, s.amount, { id: s.id, title: s.title || acc.name, source: "spend" });
    }
  }
  for (const s of state.supermarket) {
    push(s.date, s.amount, { id: s.id, title: s.store ?? "Mercado", source: "market" });
  }
  for (const f of state.fuel) {
    push(f.date, f.total, { id: f.id, title: f.station ?? "Combustível", source: "fuel" });
  }
  return { byAmount, byDateAmount };
}

function removeHit(list: LaunchHit[] | undefined, hit: LaunchHit): void {
  if (!list) return;
  const idx = list.findIndex((h) => h.id === hit.id && h.source === hit.source);
  if (idx >= 0) list.splice(idx, 1);
}

/**
 * 1) Mesma data + valor → já lançado.
 * 2) Mesmo valor em outra data → só conta como repetido se o estabelecimento for
 *    diferente (descrição que o usuário escreveu). Mesmo estabelecimento em outra
 *    data é um lançamento NOVO.
 * Cada lançamento existente só pode casar com uma linha do extrato.
 */
function takeHit(
  indexes: ReturnType<typeof buildLaunchIndexes>,
  date: string,
  amount: number,
  title: string,
): LaunchHit | undefined {
  if (!(amount > 0)) return undefined;
  const aKey = amountKey(amount);

  if (date) {
    const dKey = `${date}|${aKey}`;
    const dated = indexes.byDateAmount.get(dKey);
    if (dated && dated.length > 0) {
      const hit = dated.shift()!;
      removeHit(indexes.byAmount.get(aKey), hit);
      return hit;
    }
  }

  const byValue = indexes.byAmount.get(aKey);
  if (!byValue || byValue.length === 0) return undefined;

  const idx = byValue.findIndex(
    (h) => h.date !== date && !sameEstablishment(h.title, title),
  );
  if (idx < 0) return undefined;
  const [hit] = byValue.splice(idx, 1);
  if (hit.date) {
    removeHit(indexes.byDateAmount.get(`${hit.date}|${aKey}`), hit);
  }
  return hit;
}

function findMovementById(movements: Movement[], id: string | undefined): Movement | undefined {
  if (!id) return undefined;
  return movements.find((m) => m.id === id);
}

/** Destino atual de um lançamento do fluxo: entrada, conta fixa/variável/recorrente vinculada, ou saída livre. */
export function currentDestinationOfMovement(m: Movement, state: AppState): StatementDestination {
  if (m.kind === "income") return { kind: "income" };
  const fixed = state.fixedAccounts.find((a) => a.linkedMovementId === m.id);
  if (fixed) return { kind: "fixed", accountId: fixed.id };
  const variable = state.variableAccounts.find((a) =>
    (a.spends ?? []).some((sp) => sp.linkedMovementId === m.id),
  );
  if (variable) return { kind: "variable", accountId: variable.id };
  const recurring = state.recurringAccounts.find((a) =>
    (a.spends ?? []).some((sp) => sp.linkedMovementId === m.id),
  );
  if (recurring) return { kind: "recurring", accountId: recurring.id };
  return { kind: "flow" };
}

/**
 * Monta linhas editáveis do extrato e marca como já lançadas as que batem
 * em valor (e data, se coincidir) com movimentos / gastos / mercado / combustível.
 */
export function buildImportRows(lines: ParsedStatementLine[], state: AppState): StatementImportRow[] {
  const indexes = buildLaunchIndexes(state);

  return lines.map((line) => {
    const hit = takeHit(indexes, line.date, line.amount, line.title);
    const already = Boolean(hit);
    const matched =
      hit?.source === "movement" ? findMovementById(state.movements, hit.id) : undefined;

    return {
      ...line,
      // Sem data identificada: o usuário precisa preencher antes de selecionar.
      selected: !already && Boolean(line.date),
      alreadyLaunched: already,
      matchedMovementId: matched?.id ?? (hit?.source === "movement" ? hit.id : undefined),
      // Linha já lançada: começa com o destino real do lançamento (não com um palpite pelo nome).
      destination: matched ? currentDestinationOfMovement(matched, state) : defaultDestination(line, state),
    };
  });
}

/**
 * Recalcula “já lançado” após editar data/valor/descrição.
 * Mesma data + valor = já lançado; outra data só se o estabelecimento for diferente.
 */
export function rowMatchesExisting(
  date: string,
  amount: number,
  title: string,
  state: AppState,
): boolean {
  if (!(amount > 0)) return false;

  const check = (entryDate: string, entryAmount: number, entryTitle: string): boolean => {
    if (!amountsEqual(entryAmount, amount)) return false;
    if (entryDate === date) return true;
    return !sameEstablishment(entryTitle, title);
  };

  for (const m of state.movements) {
    if (check(m.date, m.amount, m.title)) return true;
  }
  for (const acc of state.variableAccounts) {
    for (const s of acc.spends ?? []) {
      if (check(s.date, s.amount, s.title || acc.name)) return true;
    }
  }
  for (const acc of state.recurringAccounts) {
    for (const s of acc.spends ?? []) {
      if (check(s.date, s.amount, s.title || acc.name)) return true;
    }
  }
  for (const s of state.supermarket) {
    if (check(s.date, s.amount, s.store ?? "Mercado")) return true;
  }
  for (const f of state.fuel) {
    if (check(f.date, f.total, f.station ?? "Combustível")) return true;
  }
  return false;
}

export function destinationKey(dest: StatementDestination): string {
  if (dest.accountId) return `${dest.kind}:${dest.accountId}`;
  return dest.kind;
}

export function destinationsEqual(a: StatementDestination, b: StatementDestination): boolean {
  return destinationKey(a) === destinationKey(b);
}
