import type { AppState, Movement } from "../types";
import { computeMonthDashboardBalance, prevMonthKey } from "../utils/format";

export const INHERIT_INCOME_TITLE = "Saldo herdado (mês anterior)";
export const INHERIT_DEFICIT_TITLE = "Saldo herdado (déficit mês anterior)";

function isInheritTitle(title: string): boolean {
  return title === INHERIT_INCOME_TITLE || title === INHERIT_DEFICIT_TITLE;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Mantém o «Saldo herdado» de cada mês igual ao saldo real do mês anterior.
 * Sem isso, o herdado seria uma foto do dia em que o mês foi aberto e ficaria errado
 * se o mês anterior fosse editado depois (lançamento novo, importação, exclusão…).
 *
 * Devolve o mesmo objeto `state` quando nada muda (evita loops de atualização).
 */
export function reconcileInheritedBalances(state: AppState): {
  state: AppState;
  changedIds: string[];
} {
  const months = new Set<string>();
  for (const m of state.movements) {
    if (isInheritTitle(m.title) && /^\d{4}-\d{2}-01$/.test(m.date)) months.add(m.date.slice(0, 7));
  }
  if (months.size === 0) return { state, changedIds: [] };

  let current = state;
  const changedIds: string[] = [];

  for (const ym of [...months].sort()) {
    const startDate = `${ym}-01`;
    const inherited = current.movements.filter((m) => isInheritTitle(m.title) && m.date === startDate);
    if (inherited.length === 0) continue;
    const keep = inherited[0]!;

    const bal = round2(computeMonthDashboardBalance(current, prevMonthKey(ym)));
    let desired: Movement | null = null;
    if (bal > 0.005) {
      desired = { id: keep.id, kind: "income", amount: bal, title: INHERIT_INCOME_TITLE, date: startDate };
    } else if (bal < -0.005) {
      desired = {
        id: keep.id,
        kind: "expense",
        amount: Math.abs(bal),
        title: INHERIT_DEFICIT_TITLE,
        date: startDate,
      };
    }

    const sameAsKeep =
      desired != null &&
      keep.kind === desired.kind &&
      keep.title === desired.title &&
      Math.abs(keep.amount - desired.amount) < 0.005 &&
      inherited.length === 1;
    if (desired == null && inherited.length === 0) continue;
    if (sameAsKeep) continue;

    const dropIds = new Set(inherited.map((m) => m.id));
    const movements: Movement[] = [];
    let placed = false;
    for (const m of current.movements) {
      if (!dropIds.has(m.id)) {
        movements.push(m);
        continue;
      }
      if (desired && !placed && m.id === keep.id) {
        movements.push(desired);
        placed = true;
      }
    }
    current = { ...current, movements };
    changedIds.push(keep.id);
  }

  return { state: current, changedIds };
}
