import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useFinance } from "../context/FinanceContext";
import type { ExpenseNature, Movement, MovementKind } from "../types";
import { formatBRL, formatShortDate, parseMoney } from "../utils/format";
import { IconEdit, IconSearch, IconTrash, IconX } from "./Icons";
import { USERS_ALL_OPTION, USERS_SYNC_EVENT, loadUsers } from "../users";
import { buildExpenseAccountOptions } from "./expenseAccountPicker";
import { currentDestinationOfMovement } from "../statementImport/matchMovements";

type KindFilter = "all" | MovementKind;

const CHECK_MODE_KEY = "financas.history.checkMode";
const CHECKED_IDS_KEY = "financas.history.checkedIds";

function loadCheckMode(): boolean {
  try {
    return localStorage.getItem(CHECK_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

function loadCheckedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(CHECKED_IDS_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function matchesSearchQuery(title: string, dateIso: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (title.toLowerCase().includes(q)) return true;
  if (dateIso.toLowerCase().includes(q)) return true;
  const br = formatShortDate(dateIso).toLowerCase();
  return br.includes(q);
}

export function MovementsView() {
  const { state, removeMovement, updateMovement, assignMovementToAccount } = useFinance();
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Movement | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editKind, setEditKind] = useState<MovementKind>("expense");
  const [editNature, setEditNature] = useState<ExpenseNature | "">("");
  const [editResponsible, setEditResponsible] = useState(USERS_ALL_OPTION);
  /** Conta configurada do lançamento: "" = nenhuma (saída livre) ou `tipo:id`. */
  const [editAccount, setEditAccount] = useState("");
  const accountOptions = useMemo(() => buildExpenseAccountOptions(state), [state]);
  /** Nome da conta configurada (Mercado, Combustível…) de cada saída vinculada, por id do lançamento. */
  const accountNameByMovement = useMemo(() => {
    const map = new Map<string, { name: string; kind: "fixed" | "variable" | "recurring" }>();
    for (const a of state.fixedAccounts) {
      if (a.linkedMovementId) map.set(a.linkedMovementId, { name: a.name, kind: "fixed" });
    }
    for (const a of state.variableAccounts) {
      for (const sp of a.spends ?? []) {
        if (sp.linkedMovementId) map.set(sp.linkedMovementId, { name: a.name, kind: "variable" });
      }
    }
    for (const a of state.recurringAccounts) {
      for (const sp of a.spends ?? []) {
        if (sp.linkedMovementId) map.set(sp.linkedMovementId, { name: a.name, kind: "recurring" });
      }
    }
    return map;
  }, [state.fixedAccounts, state.variableAccounts, state.recurringAccounts]);
  const [users, setUsers] = useState<string[]>(() => loadUsers());
  // Checklist só visual (conferência pessoal): não altera nenhum dado financeiro.
  const [checkMode, setCheckMode] = useState<boolean>(() => loadCheckMode());
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => loadCheckedIds());

  useEffect(() => {
    try {
      localStorage.setItem(CHECK_MODE_KEY, checkMode ? "1" : "0");
    } catch {
      /* sem armazenamento: o controle só vale nesta sessão */
    }
  }, [checkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKED_IDS_KEY, JSON.stringify([...checkedIds]));
    } catch {
      /* idem */
    }
  }, [checkedIds]);

  const toggleChecked = (id: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  useEffect(() => {
    const sync = () => setUsers(loadUsers());
    window.addEventListener(USERS_SYNC_EVENT, sync);
    return () => window.removeEventListener(USERS_SYNC_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!editing) return;
    setEditTitle(editing.title);
    setEditAmount(String(editing.amount).replace(".", ","));
    setEditDate(editing.date);
    setEditKind(editing.kind);
    setEditNature(editing.nature ?? "");
    setEditResponsible(editing.responsible || USERS_ALL_OPTION);
    const dest = currentDestinationOfMovement(editing, state);
    setEditAccount(dest.accountId ? `${dest.kind}:${dest.accountId}` : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);

  const sorted = useMemo(
    () =>
      [...state.movements].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [state.movements],
  );

  const filtered = useMemo(() => {
    return sorted.filter((m) => {
      if (kindFilter !== "all" && m.kind !== kindFilter) return false;
      return matchesSearchQuery(m.title, m.date, search);
    });
  }, [sorted, kindFilter, search]);

  const searchTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const m of filtered) {
      if (m.kind === "income") income += m.amount;
      else expense += m.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);
  const showSearchTotal = search.trim().length > 0 && filtered.length > 0;

  const hasAny = sorted.length > 0;
  const emptyBecauseFilter = hasAny && filtered.length === 0;

  const submitEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const amount = parseMoney(editAmount);
    const title = editTitle.trim();
    if (!title || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(editDate)) return;

    updateMovement(editing.id, {
      title,
      amount,
      date: editDate,
      kind: editKind,
      responsible: editResponsible || USERS_ALL_OPTION,
      nature: editKind === "expense" && editNature ? editNature : undefined,
    });
    // Liga (ou desliga) o lançamento à conta configurada, sem criar outro lançamento.
    const [accKind, accId] = editAccount.split(":");
    if (editKind === "expense" && accId && (accKind === "fixed" || accKind === "variable" || accKind === "recurring")) {
      assignMovementToAccount(editing.id, { kind: accKind, accountId: accId });
    } else {
      assignMovementToAccount(editing.id, { kind: "none" });
    }
    setEditing(null);
  };

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem" }}>Histórico</h3>
      {hasAny ? (
        <div className="history-filters">
          <div className="history-kind-tabs" role="tablist" aria-label="Tipo de lançamento">
            <button
              type="button"
              role="tab"
              aria-selected={kindFilter === "all"}
              className={kindFilter === "all" ? "is-active" : ""}
              onClick={() => setKindFilter("all")}
            >
              Todos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kindFilter === "income"}
              className={kindFilter === "income" ? "is-active income-tab" : ""}
              onClick={() => setKindFilter("income")}
            >
              Entrada
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kindFilter === "expense"}
              className={kindFilter === "expense" ? "is-active expense-tab" : ""}
              onClick={() => setKindFilter("expense")}
            >
              Saída
            </button>
          </div>
          <div className="history-search-row">
          <label className="history-search">
            <IconSearch aria-hidden />
            <input
              type="search"
              className="input"
              placeholder="Localizar no histórico…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Localizar no histórico"
              autoComplete="off"
            />
          </label>
          <div className="history-check-control">
            <label className="history-check-toggle">
              <input
                type="checkbox"
                checked={checkMode}
                onChange={(e) => setCheckMode(e.target.checked)}
              />
              <span>Conferir</span>
            </label>
            {checkMode && checkedIds.size > 0 ? (
              <button
                type="button"
                className="btn btn-ghost history-check-clear"
                onClick={() => setCheckedIds(new Set())}
              >
                Limpar marcas ({checkedIds.size})
              </button>
            ) : null}
          </div>
          </div>
        </div>
      ) : null}
      {!hasAny ? (
        <p className="empty">Nenhum lançamento ainda.</p>
      ) : emptyBecauseFilter ? (
        <p className="empty">Nenhum lançamento corresponde aos filtros.</p>
      ) : (
        <>
        {filtered.map((m) => (
          <div
            key={m.id}
            className={`list-item${checkMode && checkedIds.has(m.id) ? " is-checked" : ""}`}
          >
            <div className="list-item-meta">
              <h4>{m.title}</h4>
              <small>
                {formatShortDate(m.date)}
                {m.kind === "expense" && (accountNameByMovement.get(m.id) || m.nature) ? (
                  <>
                    {" · "}
                    {(() => {
                      const acc = accountNameByMovement.get(m.id);
                      if (acc) {
                        return (
                          <span className={`badge ${acc.kind === "fixed" ? "fixed" : "variable"}`}>
                            {acc.name}
                          </span>
                        );
                      }
                      return (
                        <span className={`badge ${m.nature}`}>
                          {m.nature === "fixed" ? "fixa" : "variável"}
                        </span>
                      );
                    })()}
                  </>
                ) : null}
                {m.responsible ? <>{" · "}{m.responsible}</> : null}
              </small>
            </div>
            <div className="list-item-amount-actions">
              <div className={`amount ${m.kind}`}>
                {m.kind === "expense" ? "−" : "+"}
                {formatBRL(m.amount)}
              </div>
              {checkMode ? (
                <input
                  type="checkbox"
                  className="history-row-check"
                  checked={checkedIds.has(m.id)}
                  onChange={() => toggleChecked(m.id)}
                  aria-label={`Marcar como conferido: ${m.title}`}
                />
              ) : null}
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                onClick={() => setEditing(m)}
                aria-label="Editar lançamento"
                title="Editar"
              >
                <IconEdit aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--danger"
                onClick={() => removeMovement(m.id)}
                aria-label="Excluir lançamento"
                title="Excluir"
              >
                <IconTrash aria-hidden />
              </button>
            </div>
          </div>
        ))}
        {showSearchTotal ? (
          <div className="history-search-total" role="status" aria-live="polite">
            <div className="history-search-total-title">
              Total localizado ({filtered.length} {filtered.length === 1 ? "lançamento" : "lançamentos"})
            </div>
            {searchTotals.income > 0 ? (
              <div className="history-search-total-row">
                <span>Entradas</span>
                <strong className="amount income">+{formatBRL(searchTotals.income)}</strong>
              </div>
            ) : null}
            {searchTotals.expense > 0 ? (
              <div className="history-search-total-row">
                <span>Saídas</span>
                <strong className="amount expense">−{formatBRL(searchTotals.expense)}</strong>
              </div>
            ) : null}
            {searchTotals.income > 0 && searchTotals.expense > 0 ? (
              <div className="history-search-total-row history-search-total-row--net">
                <span>Saldo</span>
                <strong>
                  {searchTotals.net < 0 ? "−" : ""}
                  {formatBRL(Math.abs(searchTotals.net))}
                </strong>
              </div>
            ) : null}
          </div>
        ) : null}
        </>
      )}

      {editing ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setEditing(null)}>
          <div
            className="modal-panel movement-edit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="movement-edit-title"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="modal-head">
              <div className="modal-head__text">
                <h2 id="movement-edit-title">Editar lançamento</h2>
                <p>Altere os dados deste movimento no fluxo.</p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setEditing(null)}
                aria-label="Fechar"
              >
                <IconX aria-hidden />
              </button>
            </div>
            <form className="movement-edit-form" onSubmit={submitEdit}>
              <label>
                Descrição
                <input
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <label>
                Valor
                <input
                  className="input"
                  inputMode="decimal"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  required
                />
              </label>
              <label>
                Data
                <input
                  className="input"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  required
                />
              </label>
              <label>
                Tipo
                <select
                  className="input"
                  value={editKind}
                  onChange={(e) => setEditKind(e.target.value as MovementKind)}
                >
                  <option value="income">Entrada</option>
                  <option value="expense">Saída</option>
                </select>
              </label>
              {editKind === "expense" ? (
                <label>
                  Conta do sistema
                  <select
                    className="input"
                    value={editAccount}
                    onChange={(e) => setEditAccount(e.target.value)}
                  >
                    <option value="">Nenhuma (saída livre)</option>
                    {(["fixed", "variable", "recurring"] as const).map((k) => {
                      const list = accountOptions.filter((o) => o.kind === k);
                      if (list.length === 0) return null;
                      return (
                        <optgroup
                          key={k}
                          label={k === "fixed" ? "Contas fixas" : k === "variable" ? "Contas variáveis" : "Contas recorrentes"}
                        >
                          {list.map((o) => (
                            <option key={`${k}:${o.target.accountId}`} value={`${k}:${o.target.accountId}`}>
                              {o.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                  <small className="movement-edit-hint">
                    Ex.: Combustível, Mercado. O gasto passa a contar no teto dessa conta.
                  </small>
                </label>
              ) : null}
              {editKind === "expense" && !editAccount ? (
                <label>
                  Natureza
                  <select
                    className="input"
                    value={editNature}
                    onChange={(e) => setEditNature(e.target.value as ExpenseNature | "")}
                  >
                    <option value="">—</option>
                    <option value="fixed">Fixa</option>
                    <option value="variable">Variável</option>
                  </select>
                </label>
              ) : null}
              <label>
                Responsável
                <select
                  className="input"
                  value={editResponsible}
                  onChange={(e) => setEditResponsible(e.target.value)}
                >
                  <option value={USERS_ALL_OPTION}>{USERS_ALL_OPTION}</option>
                  {users
                    .filter((u) => u !== USERS_ALL_OPTION)
                    .map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                </select>
              </label>
              <div className="movement-edit-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
