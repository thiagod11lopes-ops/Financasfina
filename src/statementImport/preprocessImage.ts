/** Amplia e melhora contraste para o Tesseract (mín. ~300 dpi efetivos). */
export async function preprocessStatementImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxSide = Math.max(bitmap.width, bitmap.height);
    const scale = maxSide < 1400 ? 2.2 : maxSide < 2000 ? 1.5 : 1.15;
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return file;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      sum += g;
    }
    const mean = sum / (d.length / 4);
    // Extratos escuros (modo noite): inverter para texto escuro em fundo claro.
    const invert = mean < 110;

    for (let i = 0; i < d.length; i += 4) {
      let g = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      if (invert) g = 255 - g;
      // Contraste suave
      g = (g - 128) * 1.35 + 128;
      // Limiar adaptativo simples
      const v = g > 150 ? 255 : g < 90 ? 0 : g;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png", 1),
    );
    return blob ?? file;
  } finally {
    bitmap.close();
  }
}
