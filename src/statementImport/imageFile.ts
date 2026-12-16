/**
 * Só arquivos de imagem já existentes (galeria/arquivos). Evita "image/*", que faz
 * vários celulares oferecerem "Tirar foto" no seletor.
 */
export const STATEMENT_IMAGE_ACCEPT =
  ".png,.jpg,.jpeg,.webp,.heic,.heif,image/png,image/jpeg,image/webp,image/heic,image/heif";

const IMAGE_EXT = /\.(png|jpe?g|webp|heic|heif)$/i;

export function isStatementImageFile(file: File): boolean {
  if (file.type && file.type.startsWith("image/")) return true;
  return IMAGE_EXT.test(file.name);
}
