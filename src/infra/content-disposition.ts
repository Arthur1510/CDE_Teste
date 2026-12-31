/**
 * Para baixar com este nome. Vai duas vezes: `filename*` leva os acentos (RFC 6266), e `filename` atende quem não o lê.
 */
export function contentDispositionDeAnexo(nome: string): string {
  const semAcentos = nome.normalize("NFD").replace(/\p{M}/gu, "");
  const simples = semAcentos.replace(/[^\x20-\x7e]|["\\%]/gu, "_");
  const codificado = encodeURIComponent(nome.toWellFormed()).replace(
    /['()*]/g,
    (caractere) => `%${caractere.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${simples}"; filename*=UTF-8''${codificado}`;
}
