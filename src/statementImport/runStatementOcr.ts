import { scoreStatementText } from "./parseStatementText";
import { preprocessStatementImage } from "./preprocessImage";

export type OcrResult = {
  text: string;
  progressNote: string;
};

/**
 * OCR com pré-processamento + 2 modos de segmentação.
 * Escolhe a passagem que gera mais lançamentos parseáveis (não concatena as duas).
 */
export async function runStatementOcr(
  file: File,
  onProgress?: (pct: number, note: string) => void,
): Promise<OcrResult> {
  onProgress?.(5, "A preparar imagem…");
  const prepared = await preprocessStatementImage(file);

  const { createWorker, PSM } = await import("tesseract.js");
  onProgress?.(12, "A carregar OCR (português)…");

  const worker = await createWorker("por", 1, {
    logger: (m) => {
      if (typeof m.progress === "number") {
        const base = m.status === "recognizing text" ? 30 : 15;
        onProgress?.(
          Math.min(92, base + Math.round(m.progress * 55)),
          m.status === "recognizing text" ? "A reconhecer texto…" : "A preparar OCR…",
        );
      }
    },
  });

  try {
    await worker.setParameters({
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });

    onProgress?.(35, "1ª passagem (coluna)…");
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN });
    const pass1 = await worker.recognize(prepared);

    onProgress?.(65, "2ª passagem (bloco)…");
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const pass2 = await worker.recognize(prepared);

    const t1 = (pass1.data.text || "").trim();
    const t2 = (pass2.data.text || "").trim();

    const s1 = scoreStatementText(t1);
    const s2 = scoreStatementText(t2);
    const digitScore = (t: string) => (t.match(/\d/g)?.length ?? 0) + t.length * 0.01;

    let text: string;
    if (s1 === 0 && s2 === 0) {
      text = digitScore(t2) >= digitScore(t1) ? t2 : t1;
    } else if (s1 === s2) {
      text = digitScore(t2) >= digitScore(t1) ? t2 : t1;
    } else {
      text = s2 > s1 ? t2 : t1;
    }

    onProgress?.(100, "Concluído");
    return {
      text,
      progressNote: `OCR: ${scoreStatementText(text)} lançamento(s) detetado(s)`,
    };
  } finally {
    await worker.terminate();
  }
}
