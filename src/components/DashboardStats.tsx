import { useState } from "react";
import { formatBRL } from "../utils/format";
import type { DashboardMetricKey } from "./dashboardMetricExplain";
import { IconChevronDown, IconInfo } from "./Icons";

type Tone = "income" | "expense" | "neutral";

function StatMetric({
  metricKey,
  label,
  value,
  tone = "neutral",
  hint,
  onOpenExplain,
}: {
  metricKey: DashboardMetricKey;
  label: string;
  value: number;
  tone?: Tone;
  hint?: string;
  onOpenExplain: (key: DashboardMetricKey) => void;
}) {
  const toneClass = tone === "neutral" ? "" : ` dash-stat-metric--${tone}`;
  return (
    <div className={`dash-stat-metric${toneClass}`}>
      <div className="dash-stat-metric__main">
        <span className="dash-stat-metric__label">{label}</span>
        <strong className="dash-stat-metric__value">{formatBRL(value)}</strong>
        {hint ? <p className="dash-stat-metric__hint">{hint}</p> : null}
      </div>
      <button
        type="button"
        className="dash-stat-metric__info"
        onClick={() => onOpenExplain(metricKey)}
        aria-label={`Saber mais sobre ${label}: ${formatBRL(value)}`}
        title="Saber mais"
      >
        <IconInfo aria-hidden />
      </button>
    </div>
  );
}

type Props = {
  income: number;
  totalOut: number;
  pendingFutureMonthTotal: number;
  fixedPlanned: number;
  variableBudgetTotal: number;
  variableSpendGrandTotal: number;
  onOpenExplain: (key: DashboardMetricKey) => void;
};

export function DashboardStats({
  income,
  totalOut,
  pendingFutureMonthTotal,
  fixedPlanned,
  variableBudgetTotal,
  variableSpendGrandTotal,
  onOpenExplain,
}: Props) {
  const [resumoOpen, setResumoOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);

  return (
    <section className="dash-stats card" aria-label="Detalhes do mês">
      <button
        type="button"
        className={`dash-collapse-toggle${resumoOpen ? " is-open" : ""}`}
        aria-expanded={resumoOpen}
        aria-controls="dash-stats-resumo-panel"
        onClick={() => setResumoOpen((o) => !o)}
      >
        <span className="dash-collapse-toggle__text">
          <span className="dash-stats-group__title">Resumo</span>
          <span className="dash-stats-group__desc">Entradas, saídas, a receber e fixas do mês.</span>
        </span>
        <IconChevronDown className="dash-collapse-toggle__chevron" aria-hidden />
      </button>

      <div
        id="dash-stats-resumo-panel"
        className="dash-stats-resumo-panel"
        role="region"
        aria-label="Resumo do mês"
        hidden={!resumoOpen}
      >
        <div className="dash-stats-primary">
          <StatMetric metricKey="income" label="Entradas" value={income} tone="income" onOpenExplain={onOpenExplain} />
          <StatMetric
            metricKey="expenses"
            label="Saídas"
            value={totalOut}
            tone="expense"
            onOpenExplain={onOpenExplain}
          />
          <StatMetric
            metricKey="pendingFuture"
            label="A receber"
            value={pendingFutureMonthTotal}
            tone="income"
            hint="Pendentes na lista"
            onOpenExplain={onOpenExplain}
          />
          <StatMetric
            metricKey="fixedPlanned"
            label="Fixas planejadas"
            value={fixedPlanned}
            onOpenExplain={onOpenExplain}
          />
        </div>

        <div className="dash-stats-budget">
          <button
            type="button"
            className={`dash-collapse-toggle${budgetOpen ? " is-open" : ""}`}
            aria-expanded={budgetOpen}
            aria-controls="dash-stats-budget-panel"
            onClick={() => setBudgetOpen((o) => !o)}
          >
            <span className="dash-collapse-toggle__text">
              <span className="dash-stats-group__title">Orçamento</span>
              <span className="dash-stats-group__desc">Tetos e gastos variáveis</span>
            </span>
            <IconChevronDown className="dash-collapse-toggle__chevron" aria-hidden />
          </button>
          <div
            id="dash-stats-budget-panel"
            className="dash-stats-budget__panel"
            role="region"
            aria-label="Orçamento variável"
            hidden={!budgetOpen}
          >
            <div className="dash-stats-budget__grid">
              <StatMetric
                metricKey="variableBudget"
                label="Tetos variáveis"
                value={variableBudgetTotal}
                tone="expense"
                hint="Limite total"
                onOpenExplain={onOpenExplain}
              />
              <StatMetric
                metricKey="variableSpend"
                label="Gastos variáveis"
                value={variableSpendGrandTotal}
                tone="expense"
                hint="Já lançados"
                onOpenExplain={onOpenExplain}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
