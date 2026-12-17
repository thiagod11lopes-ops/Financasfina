import { useCallback, useEffect, useRef, useState } from "react";
import { DASHBOARD_METRIC_EXPLAIN, type DashboardMetricKey } from "./dashboardMetricExplain";
import { IconX } from "./Icons";
import { formatBRL, type ProjectionBreakdown, type ProjectionDetailItem } from "../utils/format";

const TYPEWRITER_MS = 38;

function TypewriterSubtitle({ text, onComplete }: { text: string; onComplete?: () => void }) {
  const [displayed, setDisplayed] = useState("");
  const [done, setDone] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    setDisplayed("");
    setDone(false);
    let index = 0;
    const timer = window.setInterval(() => {
      index += 1;
      setDisplayed(text.slice(0, index));
      if (index >= text.length) {
        window.clearInterval(timer);
        setDone(true);
        onCompleteRef.current?.();
      }
    }, TYPEWRITER_MS);
    return () => window.clearInterval(timer);
  }, [text]);

  return (
    <p className="dash-explain-subtitle" aria-live="polite">
      <span className="dash-explain-subtitle__text">{displayed}</span>
      {!done ? (
        <span className="dash-explain-subtitle__cursor" aria-hidden>
          |
        </span>
      ) : null}
    </p>
  );
}

type Props = {
  metric: DashboardMetricKey | null;
  monthLabel: string;
  onClose: () => void;
  /** Parcelas da projeção planejada (para o botão «Detalhes»). */
  projection?: ProjectionBreakdown;
};

function DetailLine({
  label,
  amount,
  sign,
  strong,
  hint,
}: {
  label: string;
  amount: number;
  sign?: "+" | "−";
  strong?: boolean;
  hint?: string;
}) {
  return (
    <li className={`dash-explain-detail__line${strong ? " is-strong" : ""}`}>
      <span className="dash-explain-detail__label">
        {label}
        {hint ? <small> · {hint}</small> : null}
      </span>
      <span className="dash-explain-detail__amount">
        {sign ? `${sign} ` : ""}
        {formatBRL(amount)}
      </span>
    </li>
  );
}

function DetailGroup({
  title,
  sign,
  total,
  items,
  empty,
}: {
  title: string;
  sign: "+" | "−";
  total: number;
  items: ProjectionDetailItem[];
  empty: string;
}) {
  return (
    <section className="dash-explain-detail__group">
      <h3>{title}</h3>
      <ul>
        {items.length === 0 ? (
          <li className="dash-explain-detail__empty">{empty}</li>
        ) : (
          items.map((it, i) => (
            <DetailLine key={`${it.label}-${i}`} label={it.label} hint={it.hint} amount={it.amount} />
          ))
        )}
        <DetailLine label="Subtotal" amount={total} sign={sign} strong />
      </ul>
    </section>
  );
}

export function DashboardExplainModal({ metric, monthLabel, onClose, projection }: Props) {
  const open = metric !== null;
  const content = metric ? DASHBOARD_METRIC_EXPLAIN[metric] : null;
  const [showEditGuide, setShowEditGuide] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const revealEditGuide = useCallback(() => setShowEditGuide(true), []);

  useEffect(() => {
    setShowEditGuide(false);
    setShowDetails(false);
  }, [metric]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !content || metric === null) return null;

  return (
    <div className="dash-explain-backdrop" role="presentation" onClick={onClose}>
      <div
        className={`dash-explain-panel dash-explain-panel--${content.tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dash-explain-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dash-explain-panel__glow" aria-hidden />
        <header className="dash-explain-head">
          <div className="dash-explain-head__text">
            <span className="dash-explain-head__eyebrow">{monthLabel}</span>
            <h2 id="dash-explain-title">{content.title}</h2>
          </div>
          <button type="button" className="modal-close dash-explain-close" onClick={onClose} aria-label="Fechar">
            <IconX aria-hidden />
          </button>
        </header>
        <div className="dash-explain-body">
          <TypewriterSubtitle key={metric} text={content.subtitle} onComplete={revealEditGuide} />
          {showEditGuide ? (
            <div className="dash-explain-edit-guide">
              <p className="dash-explain-edit-guide__label">Como chegar lá</p>
              <p className="dash-explain-edit-guide__text">{content.editGuide}</p>
            </div>
          ) : null}
          {metric === "projection" && projection ? (
            <>
              <button
                type="button"
                className="btn btn-primary dash-explain-detail-btn"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((v) => !v)}
              >
                {showDetails ? "Ocultar detalhes" : "Detalhes"}
              </button>
              {showDetails ? (
                <div className="dash-explain-detail">
                  <section className="dash-explain-detail__group">
                    <h3>1. Saldo do painel</h3>
                    <ul>
                      <DetailLine label="Entradas do mês" amount={projection.income} sign="+" />
                      <DetailLine label="Saídas do fluxo (total)" amount={projection.expenseFlow} sign="−" />
                      {projection.market > 0 ? (
                        <DetailLine label="Mercado (aba antiga)" amount={projection.market} sign="−" />
                      ) : null}
                      {projection.fuel > 0 ? (
                        <DetailLine label="Combustível (aba antiga)" amount={projection.fuel} sign="−" />
                      ) : null}
                      <DetailLine label="Saldo do painel" amount={projection.balance} strong />
                    </ul>
                    <p className="dash-explain-detail__note" style={{ marginTop: 10 }}>
                      Mercado, combustível e demais gastos lançados em contas variáveis/recorrentes
                      já estão dentro das «Saídas do fluxo». De onde vêm:
                    </p>
                    <ul>
                      {projection.expenseFlowItems.map((it, i) => (
                        <DetailLine key={`${it.label}-${i}`} label={it.label} hint={it.hint} amount={it.amount} />
                      ))}
                    </ul>
                  </section>
                  <section className="dash-explain-detail__group">
                    <h3>2. Gastos variáveis/recorrentes devolvidos ao saldo</h3>
                    <p className="dash-explain-detail__note">
                      Mercado, combustível e outros gastos lançados em contas variáveis ou recorrentes
                      já saíram do saldo (passo 1). Aqui eles voltam, porque os tetos (passo 5) os
                      substituem.
                    </p>
                    <ul>
                      {projection.variableInFlowItems.length === 0 ? (
                        <li className="dash-explain-detail__empty">Nenhum gasto variável no mês.</li>
                      ) : (
                        projection.variableInFlowItems.map((it, i) => (
                          <DetailLine key={`${it.label}-${i}`} label={it.label} hint={it.hint} amount={it.amount} />
                        ))
                      )}
                      <DetailLine label="Subtotal" amount={projection.variableInFlow} sign="+" strong />
                    </ul>
                  </section>
                  <DetailGroup
                    title="3. A receber até o fim do mês (inclui atrasadas)"
                    sign="+"
                    total={projection.pendingFutureTotal}
                    items={projection.pendingFutureItems}
                    empty="Nenhuma entrada futura pendente para este mês."
                  />
                  {projection.pendingFutureLaterItems.length > 0 ? (
                    <section className="dash-explain-detail__group">
                      <h3>Previstas para meses seguintes (não entram neste mês)</h3>
                      <ul>
                        {projection.pendingFutureLaterItems.map((it, i) => (
                          <DetailLine key={`${it.label}-${i}`} label={it.label} hint={it.hint} amount={it.amount} />
                        ))}
                        <DetailLine label="Total fora da projeção" amount={projection.pendingFutureLaterTotal} strong />
                      </ul>
                    </section>
                  ) : null}
                  <DetailGroup
                    title="4. Contas fixas ainda não pagas neste mês"
                    sign="−"
                    total={projection.fixedPendingTotal}
                    items={projection.fixedPendingItems}
                    empty="Todas as contas fixas já foram pagas neste mês."
                  />
                  {projection.fixedPaidItems.length > 0 ? (
                    <p className="dash-explain-detail__note">
                      Já pagas no mês (não descontam de novo):{" "}
                      {projection.fixedPaidItems.map((it) => it.label).join(", ")}.
                    </p>
                  ) : null}
                  <DetailGroup
                    title="5. Tetos das contas variáveis e recorrentes"
                    sign="−"
                    total={projection.budgetTotal}
                    items={projection.budgetItems}
                    empty="Nenhum teto definido."
                  />
                  <section className="dash-explain-detail__group dash-explain-detail__result">
                    <ul>
                      <DetailLine label="Projeção planeada (1 + 2 + 3 − 4 − 5)" amount={projection.total} strong />
                    </ul>
                  </section>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
