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
  /** YYYY-MM-DD, ou "" quando não foi possível identificar a data no extrato. */
  date: string;
  /** Nome em negrito do extrato (responsável: pessoa ou estabelecimento). */
  title: string;
  /** Tipo cinza do extrato (Compra débito, Pix enviado…). */
  typeLabel?: string;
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
