import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFinance } from "../context/FinanceContext";
import { formatBRL, parseMoney } from "../utils/format";
import { buildImportRows, findPendingFutureIncome, rowMatchesExisting } from "../statementImport/matchMovements";
import { STATEMENT_IMAGE_ACCEPT, isStatementImageFile } from "../statementImport/imageFile";
import { parseStatementText } from "../statementImport/parseStatementText";
import { runStatementOcr } from "../statementImport/runStatementOcr";
import type {
  StatementDestination,
  StatementDestinationKind,
  StatementImportRow,
} from "../statementImport/types";
import {
  buildExpenseAccountOptions,
  findFixedAccount,
  type ExpenseAccountOption,
} from "./expenseAccountPicker";
import { IconImage, IconX } from "./Icons";

type Props = {
  open: boolean;
  onClose: () => void;
  sourceFile?: File | null;
  onSourceFileConsumed?: () => void;
  onImported?: (count: number) => void;
};

type KindOption = {
  kind: StatementDestinationKind;
  label: string;
  hint: string;
  tone: "income" | "expense" | "fixed" | "variable" | "market" | "fuel";
  requiresAccount: boolean;
};

const KIND_OPTIONS: KindOption[] = [
  { kind: "income", label: "Entrada", hint: "Receita no fluxo", tone: "income", requiresAccount: false },
  { kind: "flow", label: "Saída", hint: "Gasto livre no fluxo", tone: "expense", requiresAccount: false },
  { kind: "fixed", label: "Fixa", hint: "Contas fixas configuradas", tone: "fixed", requiresAccount: true },
  {
    kind: "variable",
    label: "Variável",
    hint: "Gastos variáveis configurados",
    tone: "variable",
    requiresAccount: true,
  },
  {
    kind: "recurring",
    label: "Recorrente",
    hint: "Contas recorrentes configuradas",
    tone: "variable",
    requiresAccount: true,
  },
];

function needsAccount(kind: StatementDestinationKind): boolean {
  return kind === "fixed" || kind === "variable" || kind === "recurring";
}

/** Campo de data com rascunho local: não perde a escolha enquanto o valor ainda está incompleto. */
function DateField({
  id,
  value,
  disabled,
  onCommit,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  onCommit: (iso: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <input
      id={id}
      className="input"
      type="date"
      value={draft}
      disabled={disabled}
      aria-invalid={!value}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (/^\d{4}-\d{2}-\d{2}$/.test(v)) onCommit(v);
      }}
    />
  );
}

/** Campo de valor com rascunho local: permite apagar/trocar qualquer dígito (inclusive o primeiro). */
function AmountField({
  id,
  value,
  disabled,
  onCommit,
}: {
  id: string;
  value: number;
  disabled?: boolean;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(value).replace(".", ","));
  useEffect(() => {
    // Só ressincroniza se o valor externo mudou de fato em relação ao que está digitado.
    setDraft((d) => (parseMoney(d) === value ? d : String(value).replace(".", ",")));
  }, [value]);
  return (
    <input
      id={id}
      className="input statement-import-amount"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      aria-invalid={!(parseMoney(draft) > 0)}
      onChange={(e) => {
        const v = e.target.value.replace(/[^\d.,]/g, "");
        setDraft(v);
        const n = parseMoney(v);
        if (n > 0) onCommit(n);
      }}
    />
  );
}

export function StatementImportModal({
  open,
  onClose,
  sourceFile = null,
  onSourceFileConsumed,
  onImported,
}: Props) {
  const {
    state,
    addMovement,
    updateMovement,
    removeMovement,
    updateFixedAccount,
    addVariableSpend,
    addRecurringSpend,
    linkFutureIncomeToMovement,
    assignMovementToAccount,
  } = useFinance();
  const fileInputId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "reading" | "ready" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [rows, setRows] = useState<StatementImportRow[]>([]);
  const [progress, setProgress] = useState(0);
  const [rawText, setRawText] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [importing, setImporting] = useState(false);
  /** false = ecrã do extrato; true = ecrã de edição azul/vermelho */
  const [editing, setEditing] = useState(false);

  const configuredAccounts = useMemo(() => buildExpenseAccountOptions(state), [state]);

  const accountsByKind = useMemo(() => {
    const map: Record<"fixed" | "variable" | "recurring", ExpenseAccountOption[]> = {
      fixed: [],
      variable: [],
      recurring: [],
    };
    for (const acc of configuredAccounts) {
      map[acc.kind].push(acc);
    }
    return map;
  }, [configuredAccounts]);

  /** Sempre mostra Entrada/Saída/Fixa/Variável/Recorrente; o select avisa se não houver conta. */
  const kindOptions = KIND_OPTIONS;

  const buildDestination = useCallback(
    (kind: StatementDestinationKind, preferredAccountId?: string): StatementDestination => {
      if (!needsAccount(kind)) return { kind };
      const list = accountsByKind[kind as "fixed" | "variable" | "recurring"];
      const preferred = preferredAccountId
        ? list.find((a) => a.target.accountId === preferredAccountId)
        : undefined;
      const pick = preferred ?? list[0];
      return pick
        ? { kind, accountId: pick.target.accountId }
        : { kind };
    },
    [accountsByKind],
  );

  const reset = useCallback(() => {
    setStatus("idle");
    setStatusMsg("");
    setRows([]);
    setProgress(0);
    setRawText("");
    setShowRaw(false);
    setImporting(false);
    setEditing(false);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileRef.current) fileRef.current.value = "";
  }, []);

  const applyParsedText = useCallback(
    (text: string) => {
      setRawText(text);
      const parsed = parseStatementText(text);
      if (parsed.length === 0) {
        setRows([]);
        setStatus("error");
        setShowRaw(true);
        setStatusMsg(
          "Li o texto, mas não consegui montar os lançamentos. Toque em Editar, ajuste o texto se preciso e reanalise.",
        );
        return false;
      }
      const built = buildImportRows(parsed, state);
      // Mantém a mesma ordem do print (de cima para baixo).
      setRows(built);
      setStatus("ready");
      setShowRaw(false);
      const noDate = built.filter((r) => !r.date).length;
      const dones = built.filter((r) => r.date && r.alreadyLaunched).length;
      const news = built.filter((r) => r.date && !r.alreadyLaunched).length;
      const parts = [`${built.length} linha(s)`, `${news} nova(s)`];
      if (dones > 0) parts.push(`${dones} já lançada(s)`);
      if (noDate > 0) parts.push(`${noDate} sem data (preencha o campo piscando)`);
      setStatusMsg(parts.join(" · "));
      return true;
    },
    [state],
  );

  /** Abre sempre o ecrã de edição (mesmo modal). */
  const goToEdit = useCallback(() => {
    if (status === "reading" || importing) {
      setStatusMsg("Aguarde o OCR terminar…");
      return;
    }

    if (rows.length > 0) {
      setEditing(true);
      return;
    }

    if (rawText.trim()) {
      const ok = applyParsedText(rawText);
      if (ok) {
        setEditing(true);
        return;
      }
      setShowRaw(true);
      setEditing(true);
      setStatusMsg("Não detetei data+valor. Corrija o texto abaixo e toque em Reanalisar.");
      return;
    }

    setStatusMsg("Escolha um print e aguarde o OCR antes de editar.");
  }, [status, importing, rows.length, rawText, applyParsedText]);

  const runOcr = useCallback(
    async (file: File) => {
      setStatus("reading");
      setStatusMsg("A ler o extrato (OCR)…");
      setProgress(0);
      setRows([]);
      setRawText("");
      setShowRaw(false);
      setEditing(false);
      const url = URL.createObjectURL(file);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });

      try {
        const { text } = await runStatementOcr(file, (pct, note) => {
          setProgress(pct);
          setStatusMsg(note);
        });
        if (!text.trim()) {
          setStatus("error");
          setShowRaw(true);
          setStatusMsg("O OCR não devolveu texto. Tente outro print.");
          return;
        }
        const ok = applyParsedText(text);
        if (ok) setEditing(true);
      } catch (err) {
        console.error("[StatementImport OCR]", err);
        setStatus("error");
        setShowRaw(true);
        setStatusMsg("Falha ao ler a imagem. Pode colar o texto abaixo e reanalisar.");
      }
    },
    [applyParsedText],
  );

  const onFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      if (!isStatementImageFile(file)) {
        setStatus("error");
        setStatusMsg("Envie uma imagem (PNG, JPG ou similar).");
        return;
      }
      void runOcr(file);
    },
    [runOcr],
  );

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const sourceStartedRef = useRef<File | null>(null);
  useEffect(() => {
    if (!open) {
      sourceStartedRef.current = null;
      return;
    }
    if (!sourceFile || sourceStartedRef.current === sourceFile) return;
    sourceStartedRef.current = sourceFile;
    onSourceFileConsumed?.();
    onFile(sourceFile);
  }, [open, sourceFile, onFile, onSourceFileConsumed]);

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
      if (e.key !== "Escape" || importing) return;
      if (editing) {
        setEditing(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, importing, editing]);

  const patchRow = (id: string, patch: Partial<StatementImportRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if ("date" in patch || "amount" in patch || "title" in patch) {
          next.alreadyLaunched = rowMatchesExisting(next.date, next.amount, next.title, state);
        }
        // Data acabou de ser preenchida: já deixa a linha pronta para lançar.
        if ("date" in patch && !r.date && next.date && !("selected" in patch)) {
          next.selected = !next.alreadyLaunched;
        }
        return next;
      }),
    );
  };

  /** Linhas de entrada selecionadas que vão baixar uma entrada futura pendente (mesmo critério do lançamento). */
  const futureBaixa = useMemo(() => {
    const map = new Map<string, string>();
    const used = new Set<string>();
    for (const r of rows) {
      if (!r.selected || r.alreadyLaunched || r.destination.kind !== "income" || !r.date) continue;
      const amount = Math.abs(Number(r.amount));
      if (!(amount > 0)) continue;
      const id = findPendingFutureIncome(state, amount, r.title.trim(), r.date, used);
      if (!id) continue;
      used.add(id);
      map.set(r.id, state.futureIncomes.find((e) => e.id === id)?.title?.trim() || "entrada futura");
    }
    return map;
  }, [rows, state]);

  const selectedCount = rows.filter((r) => r.selected).length;
  const missingDateCount = rows.filter((r) => !r.date).length;
  const newCount = rows.filter((r) => r.date && !r.alreadyLaunched).length;
  const doneCount = rows.filter((r) => r.date && r.alreadyLaunched).length;
  const sortedRows = rows;

  const importSelected = () => {
    if (importing || status === "reading") return;
    const todo = rows.filter((r) => r.selected);
    if (todo.length === 0) {
      setStatusMsg("Selecione pelo menos uma linha (azul para adicionar, vermelho para substituir).");
      return;
    }

    if (todo.some((r) => !r.date)) {
      setStatusMsg("Preencha a data das linhas marcadas em vermelho (campo piscando) antes de lançar.");
      return;
    }

    const missingAccount = todo.find(
      (r) => needsAccount(r.destination.kind) && !r.destination.accountId,
    );
    if (missingAccount) {
      setStatusMsg("Há linhas de conta fixa/variável/recorrente sem conta selecionada.");
      return;
    }

    setImporting(true);
    let imported = 0;
    let skippedInvalid = 0;
    const usedFuture = new Set<string>();
    try {
      for (const row of todo) {
        const amount = Math.abs(Number(row.amount));
        if (!(amount > 0) || !row.title.trim()) {
          skippedInvalid += 1;
          continue;
        }
        const title = row.title.trim();
        const date = row.date;
        if (!date) {
          skippedInvalid += 1;
          continue;
        }
        const dest = row.destination;

        if (row.alreadyLaunched && row.matchedMovementId) {
          const kind = dest.kind === "income" ? "income" : "expense";
          updateMovement(row.matchedMovementId, {
            kind,
            amount,
            title,
            date,
            // Só marca "fixa" quando o destino é conta fixa; nos demais casos preserva a natureza atual.
            ...(kind === "expense" && dest.kind === "fixed" ? { nature: "fixed" as const } : {}),
          });
          // Aplica o destino escolhido ao lançamento existente (sem criar outro).
          if (dest.kind === "fixed" || dest.kind === "variable" || dest.kind === "recurring") {
            if (dest.accountId) {
              assignMovementToAccount(row.matchedMovementId, {
                kind: dest.kind,
                accountId: dest.accountId,
              });
            }
          } else {
            assignMovementToAccount(row.matchedMovementId, { kind: "none" });
          }
          imported += 1;
          continue;
        }

        if (dest.kind === "income") {
          const movementId = addMovement({ kind: "income", amount, title, date });
          // Se é uma entrada que estava em «A receber», baixa-a para não contar duas vezes.
          const futureId = findPendingFutureIncome(state, amount, title, date, usedFuture);
          if (futureId) {
            usedFuture.add(futureId);
            linkFutureIncomeToMovement(futureId, movementId);
          }
          imported += 1;
          continue;
        }

        if (dest.kind === "flow") {
          // Saída livre: sem natureza, para não ser tratada como gasto de teto na projeção.
          addMovement({ kind: "expense", amount, title, date });
          imported += 1;
          continue;
        }

        if (dest.kind === "fixed" && dest.accountId) {
          const account = findFixedAccount(state, dest.accountId);
          if (!account) {
            skippedInvalid += 1;
            continue;
          }
          if (account.linkedMovementId) removeMovement(account.linkedMovementId);
          const movementId = addMovement({
            kind: "expense",
            amount,
            title: account.name,
            date,
            nature: "fixed",
          });
          updateFixedAccount(account.id, {
            inFlow: true,
            linkedMovementId: movementId,
          });
          imported += 1;
          continue;
        }

        if (dest.kind === "variable" && dest.accountId) {
          const exists = state.variableAccounts.some((a) => a.id === dest.accountId);
          if (!exists) {
            skippedInvalid += 1;
            continue;
          }
          addVariableSpend(dest.accountId, { amount, title, date });
          imported += 1;
          continue;
        }

        if (dest.kind === "recurring" && dest.accountId) {
          const account = state.recurringAccounts.find((a) => a.id === dest.accountId);
          if (!account) {
            skippedInvalid += 1;
            continue;
          }
          addRecurringSpend(dest.accountId, {
            amount,
            title: title.includes(account.name) ? title : `${account.name} — ${title}`,
            date,
          });
          imported += 1;
          continue;
        }

        skippedInvalid += 1;
      }
    } finally {
      setImporting(false);
    }

    if (imported === 0) {
      setStatusMsg(
        skippedInvalid > 0
          ? "Nada foi lançado. Escolha um destino válido (conta configurada) e tente de novo."
          : "Não foi possível lançar as linhas. Verifique data, valor e descrição.",
      );
      return;
    }

    onImported?.(imported);
    onClose();
  };

  if (!open) return null;
  if (typeof document === "undefined" || !document.body) return null;

  return createPortal(
    <div
      className="modal-backdrop statement-import-backdrop"
      role="presentation"
      onClick={() => {
        if (!importing && status !== "reading") onClose();
      }}
    >
      <div
        className="modal-panel statement-import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="statement-import-title"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="modal-head">
          <div className="modal-head__text">
            <h2 id="statement-import-title">
              {editing ? "Editar lançamentos" : "Importar extrato"}
            </h2>
            <p>
              {editing
                ? "Escolha o destino real do sistema (Luz, variável, mercado…). Azul = novo · vermelho = já lançado."
                : "Envie o print. Depois toque em Editar para rever e escolher o destino configurado."}
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Fechar"
            disabled={importing}
          >
            <IconX aria-hidden />
          </button>
        </div>

        <div className="statement-import-body">
          {!editing ? (
            <div className="statement-import-upload">
              <input
                id={fileInputId}
                ref={fileRef}
                type="file"
                accept={STATEMENT_IMAGE_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  onFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="statement-import-pick"
                disabled={status === "reading" || importing}
                onClick={() => fileRef.current?.click()}
              >
                <IconImage aria-hidden />
                <span>{previewUrl ? "Trocar imagem" : "Escolher print do extrato"}</span>
              </button>
              {previewUrl ? (
                <img className="statement-import-preview" src={previewUrl} alt="Pré-visualização do extrato" />
              ) : null}
              {status === "reading" ? <p className="statement-import-status">A ler… {progress}%</p> : null}
              {statusMsg ? (
                <p className={`statement-import-status${status === "error" ? " is-error" : ""}`}>
                  {statusMsg}
                </p>
              ) : null}
              {rawText || showRaw ? (
                <div className="statement-import-raw">
                  <button
                    type="button"
                    className="statement-import-raw__toggle"
                    onClick={() => setShowRaw((v) => !v)}
                  >
                    {showRaw ? "Ocultar texto lido" : "Ver / editar texto lido pelo OCR"}
                  </button>
                  {showRaw ? (
                    <>
                      <textarea
                        className="input statement-import-raw__area"
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        rows={8}
                        placeholder="Cole o texto do extrato (data, descrição, valor)…"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          if (applyParsedText(rawText)) setEditing(true);
                        }}
                        disabled={!rawText.trim() || status === "reading" || importing}
                      >
                        Reanalisar e editar
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div className="statement-import-legend">
                <span className="statement-import-legend__new">Azul · adicionar ({newCount})</span>
                <span className="statement-import-legend__done">Vermelho · substituir ({doneCount})</span>
                {missingDateCount > 0 ? (
                  <span className="statement-import-legend__nodate">Sem data ({missingDateCount})</span>
                ) : null}
              </div>
              {statusMsg ? (
                <p className={`statement-import-status${sortedRows.length === 0 ? " is-error" : ""}`}>
                  {statusMsg}
                </p>
              ) : null}
              {sortedRows.length === 0 ? (
                <div className="statement-import-raw">
                  <p className="statement-import-status is-error">
                    Nenhuma linha ainda. Ajuste o texto (uma linha: data, descrição, valor) e reanalise.
                  </p>
                  <textarea
                    className="input statement-import-raw__area"
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    rows={10}
                    placeholder={"01/12 PIX João 50,00\n02/12 Mercado 123,45"}
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      if (applyParsedText(rawText)) {
                        setStatusMsg("Linhas atualizadas.");
                      }
                    }}
                    disabled={!rawText.trim() || importing}
                  >
                    Reanalisar texto
                  </button>
                </div>
              ) : (
                <ul className="statement-import-list">
                  {sortedRows.map((row) => {
                    const titleId = `stmt-title-${row.id}`;
                    const dateId = `stmt-date-${row.id}`;
                    const amountId = `stmt-amount-${row.id}`;
                    const typeId = `stmt-type-${row.id}`;
                    const accountFieldId = `stmt-account-${row.id}`;
                    const isIncome = row.destination.kind === "income" || row.isIncome;
                    const kindMeta = kindOptions.find((o) => o.kind === row.destination.kind);
                    const accountName =
                      needsAccount(row.destination.kind) && row.destination.accountId
                        ? accountsByKind[
                            row.destination.kind as "fixed" | "variable" | "recurring"
                          ].find((a) => a.target.accountId === row.destination.accountId)?.name
                        : undefined;
                    return (
                      <li
                        key={row.id}
                        className={`statement-import-row${
                          !row.date ? " is-nodate" : row.alreadyLaunched ? " is-done" : " is-new"
                        }`}
                      >
                        <label className="statement-import-check">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            disabled={importing}
                            onChange={(e) => patchRow(row.id, { selected: e.target.checked })}
                          />
                          <span className="statement-import-check__box" aria-hidden />
                        </label>
                        <div className="statement-import-row__main">
                          <div className="statement-import-row__top">
                            <div className="statement-import-row__top-left">
                              {!row.date ? (
                                <span className="statement-import-badge statement-import-badge--nodate">
                                  Sem data
                                </span>
                              ) : row.alreadyLaunched ? (
                                <span className="statement-import-badge">Já lançado</span>
                              ) : (
                                <span className="statement-import-badge statement-import-badge--new">
                                  Novo
                                </span>
                              )}
                              <span className="statement-import-row__dest-summary">
                                {kindMeta?.label ?? "Destino"}
                                {accountName ? ` · ${accountName}` : ""}
                              </span>
                            </div>
                            <strong
                              className={`statement-import-row__total${isIncome ? " income" : " expense"}`}
                            >
                              {isIncome ? "+" : "−"}
                              {formatBRL(row.amount)}
                            </strong>
                          </div>

                          <section className="statement-import-section">
                            <h3 className="statement-import-section__title">1. Dados do extrato</h3>
                            <div className="statement-import-field">
                              <label htmlFor={titleId}>
                                Responsável
                                {row.typeLabel ? (
                                  <span className="statement-import-field__type"> · {row.typeLabel}</span>
                                ) : null}
                              </label>
                              <input
                                id={titleId}
                                className="input statement-import-title"
                                value={row.title}
                                disabled={importing}
                                onChange={(e) => patchRow(row.id, { title: e.target.value })}
                              />
                            </div>
                            <div className="statement-import-row__facts">
                              <div className="statement-import-field">
                                <label htmlFor={dateId}>Data</label>
                                <div
                                  className={`statement-import-date-wrap${!row.date ? " is-missing" : ""}`}
                                >
                                  <DateField
                                    id={dateId}
                                    value={row.date}
                                    disabled={importing}
                                    onCommit={(iso) => patchRow(row.id, { date: iso })}
                                  />
                                </div>
                                {!row.date ? (
                                  <p className="statement-import-field__warn">
                                    Data não identificada no extrato.
                                  </p>
                                ) : null}
                              </div>
                              <div className="statement-import-field">
                                <label htmlFor={amountId}>Valor (R$)</label>
                                <AmountField
                                  id={amountId}
                                  value={row.amount}
                                  disabled={importing}
                                  onCommit={(n) => patchRow(row.id, { amount: n })}
                                />
                              </div>
                            </div>
                          </section>

                          <section className="statement-import-section statement-import-section--dest">
                            <h3 className="statement-import-section__title" id={typeId}>
                              2. Destino no sistema
                            </h3>
                            <div className="statement-import-type-chips" role="group" aria-labelledby={typeId}>
                              {kindOptions.map((o) => {
                                const selected = row.destination.kind === o.kind;
                                return (
                                  <button
                                    key={o.kind}
                                    type="button"
                                    title={o.hint}
                                    className={`statement-import-chip tone-${o.tone}${selected ? " is-selected" : ""}`}
                                    disabled={importing}
                                    aria-pressed={selected}
                                    onClick={() => {
                                      const destination = buildDestination(
                                        o.kind,
                                        row.destination.kind === o.kind
                                          ? row.destination.accountId
                                          : undefined,
                                      );
                                      patchRow(row.id, {
                                        destination,
                                        isIncome: o.kind === "income",
                                      });
                                    }}
                                  >
                                    {o.label}
                                  </button>
                                );
                              })}
                            </div>

                            {needsAccount(row.destination.kind) ? (
                              <div className="statement-import-account-panel">
                                <div className="statement-import-field">
                                  <label htmlFor={accountFieldId}>
                                    {row.destination.kind === "fixed"
                                      ? "Selecionar conta fixa"
                                      : row.destination.kind === "variable"
                                        ? "Selecionar gasto variável"
                                        : "Selecionar conta recorrente"}
                                  </label>
                                  {accountsByKind[
                                    row.destination.kind as "fixed" | "variable" | "recurring"
                                  ].length === 0 ? (
                                    <p className="statement-import-field__warn">
                                      Nenhuma conta deste tipo configurada. Crie em Contas ou escolha
                                      Saída.
                                    </p>
                                  ) : (
                                    <>
                                      <select
                                        id={accountFieldId}
                                        className="input statement-import-account"
                                        value={row.destination.accountId ?? ""}
                                        disabled={importing}
                                        onChange={(e) => {
                                          const accountId = e.target.value;
                                          patchRow(row.id, {
                                            destination: {
                                              kind: row.destination.kind,
                                              accountId: accountId || undefined,
                                            },
                                          });
                                        }}
                                      >
                                        <option value="">Selecionar conta…</option>
                                        {accountsByKind[
                                          row.destination.kind as "fixed" | "variable" | "recurring"
                                        ].map((a) => (
                                          <option key={a.target.accountId} value={a.target.accountId}>
                                            {a.name}
                                            {a.defaultAmount != null && a.defaultAmount > 0
                                              ? ` · ${formatBRL(a.defaultAmount)}`
                                              : ""}
                                          </option>
                                        ))}
                                      </select>
                                      {!row.destination.accountId ? (
                                        <p className="statement-import-field__warn">
                                          Escolha a conta para evitar lançamento errado.
                                        </p>
                                      ) : null}
                                    </>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="statement-import-section__note">
                                {row.destination.kind === "income"
                                  ? "Vai para o fluxo como entrada."
                                  : "Vai para o fluxo como saída."}
                                {futureBaixa.get(row.id) ? (
                                  <>
                                    {" "}
                                    <strong>Baixa «{futureBaixa.get(row.id)}» em A receber.</strong>
                                  </>
                                ) : null}
                              </p>
                            )}
                          </section>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="statement-import-foot">
          {editing ? (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditing(false)}
                disabled={importing}
              >
                Voltar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={importing || selectedCount === 0}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  importSelected();
                }}
              >
                {importing
                  ? "A lançar…"
                  : selectedCount > 0
                    ? `Lançar (${selectedCount})`
                    : "Lançar"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={importing}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={status === "reading" || importing}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  goToEdit();
                }}
              >
                Editar
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
