import { useCallback, useMemo, useState, type FormEvent } from "react";
import { todayIsoLocal } from "../utils/format";
import { useFinance } from "../context/FinanceContext";
import {
  digitsToDateBrDisplay,
  formatBRL,
  formatDateBr,
  formatShortDate,
  parseDateBrToIso,
  parseMoney,
} from "../utils/format";
import { IconChevronDown, IconTrash, IconX } from "./Icons";
import { DateField } from "./DraftDateField";
import type { FutureIncomeEntry } from "../types";

export function FutureIncomesView() {
  const { state, addFutureIncome, markFutureIncomeReceived, markFutureIncomePending, removeFutureIncome } =
    useFinance();
  const [newFormOpen, setNewFormOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [expectedDateBr, setExpectedDateBr] = useState(() => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return formatDateBr(iso);
  });
  const [dateError, setDateError] = useState("");

  // Confirmação ao marcar como recebido: valor, título e data podem ser ajustados.
  const [confirming, setConfirming] = useState<FutureIncomeEntry | null>(null);
  const [cAmount, setCAmount] = useState("");
  const [cTitle, setCTitle] = useState("");
  const [cDate, setCDate] = useState("");

  const openConfirm = useCallback((entry: FutureIncomeEntry) => {
    const today = todayIsoLocal();
    const planned = entry.expectedDate?.trim();
    // Previsto no passado/hoje: mantém a data; previsto para o futuro: sugere hoje (chegou antes).
    const suggested = planned && /^\d{4}-\d{2}-\d{2}$/.test(planned) && planned <= today ? planned : today;
    setConfirming(entry);
    setCAmount(String(entry.amount).replace(".", ","));
    setCTitle(entry.title);
    setCDate(suggested);
  }, []);

  const confirmReceived = useCallback(() => {
    if (!confirming) return;
    const v = parseMoney(cAmount);
    if (!(v > 0) || !cTitle.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(cDate)) return;
    markFutureIncomeReceived(confirming.id, { amount: v, title: cTitle.trim(), date: cDate });
    setConfirming(null);
  }, [confirming, cAmount, cTitle, cDate, markFutureIncomeReceived]);

  const sorted = useMemo(() => {
    return [...state.futureIncomes].sort((a, b) => {
      if (a.received !== b.received) return a.received ? 1 : -1;
      return 0;
    });
  }, [state.futureIncomes]);

  const submit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const v = parseMoney(amount);
      if (!title.trim() || v <= 0) return;
      const iso = parseDateBrToIso(expectedDateBr);
      if (!iso) {
        setDateError("Informe a data no formato DD/MM/AAAA.");
        return;
      }
      setDateError("");
      addFutureIncome({
        amount: v,
        title: title.trim(),
        expectedDate: iso,
      });
      setAmount("");
      setTitle("");
      {
        const now = new Date();
        const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        setExpectedDateBr(formatDateBr(iso));
      }
      setNewFormOpen(false);
    },
    [amount, title, expectedDateBr, addFutureIncome],
  );

  return (
    <>
      <div className="card card--collapsible card-glow">
        <div className="card-expand-head">
          <h3 id="fi-new-heading" className="card-expand-title">
            Nova entrada futura
          </h3>
          <button
            type="button"
            className="card-expand-trigger"
            aria-expanded={newFormOpen}
            aria-controls="fi-new-form"
            onClick={() => setNewFormOpen((o) => !o)}
            aria-label={newFormOpen ? "Ocultar formulário" : "Expandir formulário"}
          >
            <IconChevronDown className={newFormOpen ? "is-open" : undefined} aria-hidden />
          </button>
        </div>
        <div
          id="fi-new-form"
          className="card-expand-body"
          role="region"
          aria-labelledby="fi-new-heading"
          hidden={!newFormOpen}
        >
          <form onSubmit={submit}>
            <span className="badge">Valor, data e descrição</span>
            <div className="form-row" style={{ marginTop: 12 }}>
              <label htmlFor="fi-amount">Valor a receber (R$)</label>
              <input
                id="fi-amount"
                className="input"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-row">
              <label htmlFor="fi-date">Data prevista de entrada</label>
              <input
                id="fi-date"
                className="input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="DD/MM/AAAA"
                value={expectedDateBr}
                onChange={(e) => {
                  setDateError("");
                  setExpectedDateBr(digitsToDateBrDisplay(e.target.value));
                }}
                onBlur={() => {
                  const iso = parseDateBrToIso(expectedDateBr);
                  if (iso) setExpectedDateBr(formatDateBr(iso));
                }}
                aria-invalid={dateError ? true : undefined}
                aria-describedby={dateError ? "fi-date-error" : undefined}
              />
              {dateError ? (
                <p id="fi-date-error" className="form-field-error" role="alert">
                  {dateError}
                </p>
              ) : null}
            </div>
            <div className="form-row">
              <label htmlFor="fi-title">Descrição</label>
              <input
                id="fi-title"
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: 13º salário, reembolso cliente…"
                enterKeyHint="done"
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Adicionar à lista
            </button>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: "0.95rem" }}>Suas entradas futuras</h3>
        {sorted.length === 0 ? (
          <p className="empty">Nenhuma entrada futura cadastrada.</p>
        ) : (
          sorted.map((e) => (
            <div key={e.id} className={`list-item future-income-row ${e.received ? "is-received" : ""}`}>
              <label className="future-income-check">
                <input
                  type="checkbox"
                  checked={e.received}
                  onChange={() => {
                    if (e.received) markFutureIncomePending(e.id);
                    else openConfirm(e);
                  }}
                  aria-label={
                    e.received
                      ? "Desmarcar recebido e remover do fluxo"
                      : "Marcar como recebido e somar ao saldo"
                  }
                />
              </label>
              <div className="list-item-meta" style={{ flex: 1, minWidth: 0 }}>
                <h4>{e.title}</h4>
                <small>
                  {e.received && e.receivedAt ? (
                    <>Recebido em {formatShortDate(e.receivedAt)}</>
                  ) : e.expectedDate && e.expectedDate < todayIsoLocal() ? (
                    <strong style={{ color: "#f87171" }}>
                      Atrasada · era para {formatShortDate(e.expectedDate)} · marque ao receber
                    </strong>
                  ) : e.expectedDate ? (
                    <>Previsto para {formatShortDate(e.expectedDate)} · marque ao receber</>
                  ) : (
                    "Pendente · marque ao receber"
                  )}
                </small>
              </div>
              <div className="future-income-actions-right">
                <div className="amount income">+{formatBRL(e.amount)}</div>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => {
                    if (
                      e.received &&
                      !window.confirm(
                        "Excluir esta entrada e remover o lançamento correspondente no fluxo?",
                      )
                    ) {
                      return;
                    }
                    removeFutureIncome(e.id);
                  }}
                  aria-label={e.received ? "Excluir entrada e lançamento no fluxo" : "Excluir entrada futura"}
                  title="Excluir"
                >
                  <IconTrash aria-hidden />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {confirming ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setConfirming(null)}>
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fi-confirm-title"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="modal-head">
              <div className="modal-head__text">
                <h2 id="fi-confirm-title">Confirmar recebimento</h2>
                <p>
                  Confira se o valor, a data e o título continuam os mesmos. O que você alterar aqui vai
                  para o fluxo e também atualiza esta entrada futura.
                </p>
              </div>
              <button type="button" className="modal-close" onClick={() => setConfirming(null)} aria-label="Fechar">
                <IconX aria-hidden />
              </button>
            </div>
            <form
              className="dash-balance-income-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                confirmReceived();
              }}
            >
              <div className="form-row">
                <label htmlFor="fi-c-amount">Valor recebido (R$)</label>
                <input
                  id="fi-c-amount"
                  className="input"
                  inputMode="decimal"
                  value={cAmount}
                  onChange={(ev) => setCAmount(ev.target.value.replace(/[^\d.,]/g, ""))}
                  autoComplete="off"
                />
                {parseMoney(cAmount) !== confirming.amount ? (
                  <p className="form-row-hint">Previsto: {formatBRL(confirming.amount)}</p>
                ) : null}
              </div>
              <div className="form-row">
                <label htmlFor="fi-c-date">Data do recebimento</label>
                <DateField id="fi-c-date" value={cDate} required onCommit={setCDate} />
                {confirming.expectedDate ? (
                  <p className="form-row-hint">Previsto para {formatShortDate(confirming.expectedDate)}</p>
                ) : null}
              </div>
              <div className="form-row">
                <label htmlFor="fi-c-title">Título</label>
                <input
                  id="fi-c-title"
                  className="input"
                  value={cTitle}
                  onChange={(ev) => setCTitle(ev.target.value)}
                />
              </div>
              <div className="dash-balance-income-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(null)}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!(parseMoney(cAmount) > 0) || !cTitle.trim()}
                >
                  Confirmar recebimento
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
