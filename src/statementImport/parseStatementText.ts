import type { ParsedStatementLine } from "./types";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Normaliza ruído típico de OCR em datas/valores. */
function cleanOcrLine(line: string): string {
  return line
    .replace(/[|¦]/g, "I")
    .replace(/[‘’´`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u00a0/g, " ")
    .replace(/\b[Oo][lI|1](?=\s*[\/\-.]\s*\d)/g, "01")
    .replace(/\b[Oo](\d)/g, "0$1")
    .replace(/(\d)[Oo]\b/g, "$10")
    .replace(/(\d)[oO](\d)/g, "$10$2")
    .replace(/(\d)[lI|](?=\d)/g, "$11")
    .replace(/(\d)[lI|](?=\s*[\/\-.])/g, "$11")
    .replace(/(\d{3,})\s+(\d{2})(?!\d)/g, "$1,$2")
    .replace(/(\d),(\s+)(\d{2})(?!\d)/g, "$1,$3")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBrAmount(raw: string): number | null {
  let s = raw.replace(/\s/g, "").replace(/R\$/gi, "");
  if (!s) return null;
  const neg =
    s.startsWith("-") ||
    s.endsWith("-") ||
    s.endsWith("D") ||
    s.endsWith("d") ||
    /\bD\b/.test(raw) ||
    /^\s*-/.test(raw);
  const credit = s.endsWith("C") || s.endsWith("c") || /\bC\b/.test(raw);
  s = s.replace(/^-/, "").replace(/[-DdCc]+$/i, "");
  s = s.replace(/(\d)[.\s](\d{3})/g, "$1$2");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma) {
    if (!/^\d+\.\d{2}$/.test(s)) {
      s = s.replace(/,/g, "");
      const parts = s.split(".");
      if (parts.length > 2) {
        const dec = parts.pop();
        s = parts.join("") + "." + dec;
      }
    }
  } else if (lastComma >= 0) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  if (!Number.isFinite(n) || n === 0) return null;
  if (neg) return -Math.abs(n);
  if (credit) return Math.abs(n);
  return n;
}

function toIsoDate(day: number, month: number, year: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const y = year < 100 ? 2000 + year : year;
  const dt = new Date(y, month - 1, day);
  if (dt.getFullYear() !== y || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
  return `${y}-${pad2(month)}-${pad2(day)}`;
}

const MONTH_PT: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  março: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
};

type DateHit = { iso: string; index: number; length: number };

function monthFromToken(token: string): number | undefined {
  return MONTH_PT[token.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")];
}

function extractLongPtDate(line: string, fallbackYear: number): string | null {
  // Ontem, 02 de dezembro de 2026 | Hoje, 3 de dez de 2025 | 02 de dezembro de 2026
  const m = line.match(
    /(?:(?:hoje|ontem)\s*,?\s*)?(\d{1,2})\s+de\s+([A-Za-zçÇãÃéÉ]{3,9})(?:\s+de\s+(\d{2,4}))?/i,
  );
  if (!m) return null;
  const mon = monthFromToken(m[2]!);
  if (!mon) return null;
  const year = m[3] ? Number(m[3]) : fallbackYear;
  return toIsoDate(Number(m[1]), mon, year);
}

function extractDateHits(text: string, fallbackYear: number): DateHit[] {
  const hits: DateHit[] = [];
  const occupied: boolean[] = Array.from({ length: text.length }, () => false);

  const tryPush = (iso: string | null, index: number, length: number) => {
    if (!iso || index < 0 || length <= 0) return;
    for (let i = index; i < index + length && i < occupied.length; i++) {
      if (occupied[i]) return;
    }
    for (let i = index; i < index + length && i < occupied.length; i++) occupied[i] = true;
    hits.push({ iso, index, length });
  };

  for (const m of text.matchAll(
    /(?:(?:hoje|ontem)\s*,?\s*)?(\d{1,2})\s+de\s+([A-Za-zçÇãÃéÉ]{3,9})(?:\s+de\s+(\d{2,4}))?/gi,
  )) {
    const mon = monthFromToken(m[2]!);
    if (!mon) continue;
    const year = m[3] ? Number(m[3]) : fallbackYear;
    tryPush(toIsoDate(Number(m[1]), mon, year), m.index ?? 0, m[0].length);
  }

  for (const m of text.matchAll(/(\d{1,2})\s*[\/\-.\s]\s*(\d{1,2})\s*[\/\-.\s]\s*(\d{2,4})/g)) {
    tryPush(toIsoDate(Number(m[1]), Number(m[2]), Number(m[3])), m.index ?? 0, m[0].length);
  }

  for (const m of text.matchAll(/(\d{1,2})\s*[\/\-.]?\s*([A-Za-zçÇãÃéÉ]{3,9})\b\.?/gi)) {
    const mon = monthFromToken(m[2]!);
    if (!mon) continue;
    tryPush(toIsoDate(Number(m[1]), mon, fallbackYear), m.index ?? 0, m[0].length);
  }

  for (const m of text.matchAll(/(?:^|[\s|])(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/g)) {
    const full = m[0]!;
    const lead = full.match(/^\s|[|]/) ? 1 : 0;
    tryPush(
      toIsoDate(Number(m[1]), Number(m[2]), fallbackYear),
      (m.index ?? 0) + lead,
      full.length - lead,
    );
  }

  for (const m of text.matchAll(/(?:^|\s)(\d{2})(\d{2})(\d{4})(?!\d)/g)) {
    const lead = /^\s/.test(m[0]!) ? 1 : 0;
    tryPush(
      toIsoDate(Number(m[1]), Number(m[2]), Number(m[3])),
      (m.index ?? 0) + lead,
      m[0]!.length - lead,
    );
  }

  return hits.sort((a, b) => a.index - b.index);
}

function extractDate(
  line: string,
  fallbackYear: number,
): { iso: string; rest: string } | null {
  const long = extractLongPtDate(line, fallbackYear);
  if (long) {
    return { iso: long, rest: "" };
  }
  const hits = extractDateHits(line, fallbackYear);
  if (hits.length === 0) return null;
  const first = hits[0]!;
  const rest = `${line.slice(0, first.index)} ${line.slice(first.index + first.length)}`
    .replace(/\s+/g, " ")
    .trim();
  return { iso: first.iso, rest };
}

/** Valores BR com R$, sinal à esquerda, centavos. */
const AMOUNT_RE =
  /-?\s*(?:R\$\s*)?-?\d{1,3}(?:[.\s]\d{3})*(?:[.,]\d{2})\s*-?[DdCc]?|-?\s*(?:R\$\s*)?-?\d+[.,]\d{2}\s*-?[DdCc]?/gi;

function extractAmount(line: string): { amount: number; rest: string; raw: string } | null {
  const matches = [...line.matchAll(AMOUNT_RE)];
  if (matches.length === 0) return null;
  for (let i = matches.length - 1; i >= 0; i--) {
    const raw = matches[i]![0]!;
    if (/^\d{1,2}$/.test(raw.trim()) && Math.abs(Number(raw)) < 32) continue;
    const signed = parseBrAmount(raw);
    if (signed == null) continue;
    if (Math.abs(signed) < 0.005 || Math.abs(signed) > 1_000_000) continue;
    const rest = (
      line.slice(0, matches[i]!.index) +
      " " +
      line.slice((matches[i]!.index ?? 0) + raw.length)
    )
      .replace(/\s+/g, " ")
      .trim();
    return { amount: signed, rest, raw };
  }
  return null;
}

function isAmountOnlyLine(line: string): boolean {
  const amt = extractAmount(line);
  if (!amt) return false;
  const rest = amt.rest.replace(/[>\-–—·.|]/g, "").trim();
  return rest.length === 0 || rest.length < 3;
}

function guessIncome(title: string, signed: number, rawAmount: string, kindHint = ""): boolean {
  const t = `${title} ${kindHint}`.toLowerCase();
  const raw = rawAmount.toLowerCase();
  if (signed < 0 || /^\s*-/.test(raw) || /[\-\u2212]\s*$/.test(raw) || /\bd\b/.test(raw)) {
    return false;
  }
  if (/entrada|cr[eé]dito|rend|pix\s*rec|dep[oó]sito|sal[aá]rio|estorno|cashback|recebido/.test(t)) {
    return true;
  }
  if (
    /compra|d[eé]bito|pix\s*env|pagamento|tarifa|saque|fatura|boleto|ifood|uber|posto|enviado/.test(t)
  ) {
    return false;
  }
  if (/\bc\b/.test(raw) || /c\s*$/i.test(raw.trim())) return true;
  return signed > 0 && /entrada|rend/.test(t);
}

function isJunkLine(lower: string): boolean {
  return /^(saldo|extrato|ag[eê]ncia|conta|p[aá]gina|total|lan[cç]amentos|dispon[ií]vel|limite|per[ií]odo|emiss[aã]o|banco|cliente|cpf|cnpj|autentica|movimenta|recentes|futuros|compartilh|opini[aã]o|expectativa|atendendo)/.test(
    lower,
  );
}

function isKindLabel(lower: string): boolean {
  return /^(entrada|sa[ií]da|compra\s*d[eé]bito|compra\s*cr[eé]dito|pix\s*enviado|pix\s*recebido|transfer[eê]ncia|pagamento|tarifa|rendimento|dep[oó]sito)$/.test(
    lower.replace(/\s+/g, " ").trim(),
  );
}

function cleanTitle(title: string): string {
  return title
    .replace(AMOUNT_RE, " ")
    .replace(/[>]+/g, " ")
    .replace(/^\W+/, "")
    .replace(/\d{3,}\s*$/g, "") // sufixo OCR tipo Assai Atacad0212
    .replace(/\s+/g, " ")
    .replace(/^[\-–—|:·.,=]+/, "")
    .replace(/[\-–—|:·.,]+$/, "")
    .trim();
}

function pushLine(
  out: ParsedStatementLine[],
  seen: Set<string>,
  dateIso: string,
  titleRaw: string,
  signed: number,
  rawAmount: string,
  kindHint = "",
) {
  let title = cleanTitle(titleRaw);
  if (title.length < 2) {
    title = cleanTitle(kindHint) || "Lançamento";
  }
  let amountSigned = signed;
  if (amountSigned > 0 && /[\-–—]\s*$/.test(titleRaw.trim())) {
    amountSigned = -Math.abs(amountSigned);
  }
  if (amountSigned > 0 && /compra|d[eé]bito|pix\s*env|enviado|pagamento/.test(kindHint.toLowerCase())) {
    amountSigned = -Math.abs(amountSigned);
  }
  const amount = Math.abs(amountSigned);
  if (!(amount > 0)) return;
  const isIncome = guessIncome(title, amountSigned, rawAmount, kindHint);
  const key = `${dateIso}|${amount.toFixed(2)}|${title.toLowerCase().slice(0, 32)}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    id: crypto.randomUUID(),
    date: dateIso,
    title: title.slice(0, 120),
    amount,
    isIncome,
  });
}

function splitByDates(text: string, fallbackYear: number): string[] {
  const hits = extractDateHits(text, fallbackYear);
  if (hits.length <= 1) return [text];
  const parts: string[] = [];
  for (let i = 0; i < hits.length; i++) {
    const start = hits[i]!.index;
    const end = i + 1 < hits.length ? hits[i + 1]!.index : text.length;
    const slice = text.slice(start, end).trim();
    if (slice.length >= 3) parts.push(slice);
  }
  return parts.length > 0 ? parts : [text];
}

/**
 * Extratos de app (Nubank etc.): data no cabeçalho do dia, descrição numa linha, valor na seguinte.
 */
function parseAppStatementLines(
  rawLines: string[],
  fallbackYear: number,
): ParsedStatementLine[] {
  const out: ParsedStatementLine[] = [];
  const seen = new Set<string>();
  let lastDate: string | null = null;
  let kindHint = "";
  let pendingTitle = "";

  for (const raw of rawLines) {
    const line = cleanOcrLine(raw);
    if (line.length < 2) continue;
    const lower = line.toLowerCase();

    const dayIso = extractLongPtDate(line, fallbackYear);
    if (
      dayIso &&
      /(?:hoje|ontem|\d{1,2}\s+de\s+[a-zçãé]{3,})/i.test(lower) &&
      !isAmountOnlyLine(line)
    ) {
      lastDate = dayIso;
      kindHint = "";
      pendingTitle = "";
      continue;
    }

    if (isJunkLine(lower) || /saldo\s+do\s+dia/.test(lower)) {
      pendingTitle = "";
      continue;
    }

    if (isKindLabel(lower)) {
      kindHint = line;
      pendingTitle = "";
      continue;
    }

    if (isAmountOnlyLine(line)) {
      const amt = extractAmount(line)!;
      if (!lastDate) {
        // Sem data de cabeçalho: tenta ddmm colado no título (Atacad0212)
        const m = pendingTitle.match(/(\d{2})(\d{2})\s*$/);
        if (m) {
          lastDate = toIsoDate(Number(m[1]), Number(m[2]), fallbackYear);
        }
      }
      if (!lastDate) {
        pendingTitle = "";
        continue;
      }
      const title = pendingTitle || kindHint || "Lançamento";
      pushLine(out, seen, lastDate, title, amt.amount, amt.raw, kindHint);
      pendingTitle = "";
      continue;
    }

    // Linha com data + valor clássicos
    const dated = extractDate(line, fallbackYear);
    if (dated?.iso) lastDate = dated.iso;
    const withAmount = extractAmount(dated?.rest ?? line);
    if (withAmount && (dated || lastDate)) {
      const dateIso = dated?.iso ?? lastDate!;
      pushLine(
        out,
        seen,
        dateIso,
        withAmount.rest || pendingTitle || kindHint,
        withAmount.amount,
        withAmount.raw,
        kindHint,
      );
      pendingTitle = "";
      continue;
    }

    // Descrição do comerciante (guarda para o valor na linha seguinte)
    if (!isJunkLine(lower) && line.length >= 3 && !/^[\W\d]+$/.test(line)) {
      pendingTitle = line.replace(/>/g, "").trim();
    }
  }

  return out;
}

/**
 * Extrai linhas de lançamento de texto OCR de extrato bancário (pt-BR).
 */
export function parseStatementText(
  text: string,
  fallbackYear = new Date().getFullYear(),
): ParsedStatementLine[] {
  const normalized = text
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");

  const rawLines = normalized.split(/\n+/).map((l) => l.trim()).filter((l) => l.length >= 2);

  // 1) Formato app (descrição / valor em linhas separadas)
  const appParsed = parseAppStatementLines(rawLines, fallbackYear);
  if (appParsed.length > 0) {
    return appParsed.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  // 2) Formato clássico (data+valor na mesma linha)
  const seedLines = rawLines.map((l) => cleanOcrLine(l)).filter((l) => l.length >= 3);
  const expanded: string[] = [];
  for (const line of seedLines) {
    const dateHits = extractDateHits(line, fallbackYear);
    if (dateHits.length > 1) expanded.push(...splitByDates(line, fallbackYear));
    else expanded.push(line);
  }

  const lines: string[] = [];
  for (const line of expanded) {
    const onlyAmount = isAmountOnlyLine(line) && !extractDate(line, fallbackYear) && line.length < 36;
    if (onlyAmount && lines.length > 0) {
      lines[lines.length - 1] = `${lines[lines.length - 1]} ${line}`;
    } else {
      lines.push(line);
    }
  }

  const out: ParsedStatementLine[] = [];
  const seen = new Set<string>();
  let lastDate: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!;
    const lower = line.toLowerCase();
    if (isJunkLine(lower) || /saldo\s+do\s+dia/.test(lower)) continue;

    let dateIso: string | null = null;
    const dated = extractDate(line, fallbackYear);
    if (dated) {
      dateIso = dated.iso;
      lastDate = dated.iso;
      line = dated.rest;
      if (!line && isAmountOnlyLine(lines[i]!)) {
        // só cabeçalho de data
        continue;
      }
    } else if (lastDate) {
      dateIso = lastDate;
    } else {
      continue;
    }

    let amt = extractAmount(line);
    if (!amt && i + 1 < lines.length) {
      const next = lines[i + 1]!;
      if (isAmountOnlyLine(next)) {
        amt = extractAmount(next);
        i += 1;
      }
    }
    if (!amt) continue;

    pushLine(out, seen, dateIso, amt.rest || line, amt.amount, amt.raw);
  }

  if (out.length === 0) {
    const flat = cleanOcrLine(text.replace(/\n+/g, " "));
    const hits = extractDateHits(flat, fallbackYear);
    for (let i = 0; i < hits.length; i++) {
      const start = hits[i]!.index + hits[i]!.length;
      const end = i + 1 < hits.length ? hits[i + 1]!.index : flat.length;
      const chunk = flat.slice(start, end).trim();
      const amt = extractAmount(chunk);
      if (!amt) continue;
      pushLine(out, seen, hits[i]!.iso, amt.rest || chunk, amt.amount, amt.raw);
    }
  }

  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Conta quantos lançamentos um texto OCR renderia (para escolher a melhor passagem). */
export function scoreStatementText(text: string, fallbackYear = new Date().getFullYear()): number {
  return parseStatementText(text, fallbackYear).length;
}
