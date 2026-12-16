import { buildExpenseAccountOptions } from "../components/expenseAccountPicker";
import type { AppState, Movement } from "../types";
import type { ParsedStatementLine, StatementDestination, StatementImportRow } from "./types";

function amountsEqual(a: number, b: number): boolean {
  return Math.abs(Math.abs(a) - Math.abs(b)) < 0.015;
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
  source: "movement" | "spend" | "market" | "fuel";
};

/** Índice por valor absoluto (e secundário por data+valor). */
function buildLaunchIndexes(state: AppState): {
  byAmount: Map<string, LaunchHit[]>;
  byDateAmount: Map<string, LaunchHit[]>;
} {
  const byAmount = new Map<string, LaunchHit[]>();
  const byDateAmount = new Map<string, LaunchHit[]>();

  const push = (date: string, amount: number, hit: Omit<LaunchHit, "date">) => {
    if (!(amount > 0)) return;
    const full: LaunchHit = { ...hit, date: date || "" };
    const aKey = amountKey(amount);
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
    push(m.date, m.amount, { id: m.id, source: "movement" });
  }
  for (const acc of state.variableAccounts) {
    for (const s of acc.spends ?? []) {
      push(s.date, s.amount, { id: s.id, source: "spend" });
    }
  }
  for (const acc of state.recurringAccounts) {
    for (const s of acc.spends ?? []) {
      push(s.date, s.amount, { id: s.id, source: "spend" });
    }
  }
  for (const s of state.supermarket) {
    push(s.date, s.amount, { id: s.id, source: "market" });
  }
  for (const f of state.fuel) {
    push(f.date, f.total, { id: f.id, source: "fuel" });
  }
  return { byAmount, byDateAmount };
}

function removeHit(list: LaunchHit[] | undefined, hit: LaunchHit): void {
  if (!list) return;
  const idx = list.findIndex((h) => h.id === hit.id && h.source === hit.source);
  if (idx >= 0) list.splice(idx, 1);
}

/**
 * Preferência: mesma data + valor. Se não houver, basta o mesmo valor.
 * Cada lançamento existente só pode casar com uma linha do extrato.
 */
function takeHit(
  indexes: ReturnType<typeof buildLaunchIndexes>,
  date: string,
  amount: number,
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
  const hit = byValue.shift()!;
  if (hit.date) {
    removeHit(indexes.byDateAmount.get(`${hit.date}|${aKey}`), hit);
  }
  return hit;
}

function findMovementById(movements: Movement[], id: string | undefined): Movement | undefined {
  if (!id) return undefined;
  return movements.find((m) => m.id === id);
}

/**
 * Monta linhas editáveis do extrato e marca como já lançadas as que batem
 * em valor (e data, se coincidir) com movimentos / gastos / mercado / combustível.
 */
export function buildImportRows(lines: ParsedStatementLine[], state: AppState): StatementImportRow[] {
  const indexes = buildLaunchIndexes(state);

  return lines.map((line) => {
    const hit = takeHit(indexes, line.date, line.amount);
    const already = Boolean(hit);
    const matched =
      hit?.source === "movement" ? findMovementById(state.movements, hit.id) : undefined;

    return {
      ...line,
      selected: !already,
      alreadyLaunched: already,
      matchedMovementId: matched?.id ?? (hit?.source === "movement" ? hit.id : undefined),
      destination: defaultDestination(line, state),
    };
  });
}

/** Recalcula “já lançado” após o utilizador editar data/valor — basta o valor. */
export function rowMatchesExisting(_date: string, amount: number, state: AppState): boolean {
  if (!(amount > 0)) return false;

  for (const m of state.movements) {
    if (amountsEqual(m.amount, amount)) return true;
  }
  for (const acc of state.variableAccounts) {
    for (const s of acc.spends ?? []) {
      if (amountsEqual(s.amount, amount)) return true;
    }
  }
  for (const acc of state.recurringAccounts) {
    for (const s of acc.spends ?? []) {
      if (amountsEqual(s.amount, amount)) return true;
    }
  }
  for (const s of state.supermarket) {
    if (amountsEqual(s.amount, amount)) return true;
  }
  for (const f of state.fuel) {
    if (amountsEqual(f.total, amount)) return true;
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
