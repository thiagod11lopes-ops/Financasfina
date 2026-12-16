export type StatementDestinationKind =
  | "income"
  | "flow"
  | "fixed"
  | "variable"
  | "recurring"
  | "supermarket"
  | "fuel";

/** Destino do lançamento alinhado ao que o sistema tem configurado. */
export type StatementDestination = {
  kind: StatementDestinationKind;
  /** Obrigatório para fixed / variable / recurring */
  accountId?: string;
};

/** @deprecated prefer StatementDestination — mantido só para diffs antigos */
export type StatementCategory = StatementDestinationKind;

export type ParsedStatementLine = {
  id: string;
  date: string;
  title: string;
  amount: number;
  /** true = crédito / entrada no extrato */
  isIncome: boolean;
};

export type StatementImportRow = ParsedStatementLine & {
  selected: boolean;
  alreadyLaunched: boolean;
  matchedMovementId?: string;
  destination: StatementDestination;
};
