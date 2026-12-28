const DESTINO_PADRAO = "/projetos";
const BASE = "http://interno.invalid";

/** `//`, `\` e caracteres de controle, também codificados: navegadores e servidores os leem de formas diferentes. */
const CAMINHO_AMBIGUO = /^\/\/|\\|[\u0000-\u0020\u007f]|%(5c|2f|[01][0-9a-f]|7f)/i;

/** Só endereços do próprio site: do contrário, um link do CDE levaria a uma página falsa de login. */
export function destinoSeguro(voltar: string | undefined): string {
  if (!voltar?.startsWith("/") || CAMINHO_AMBIGUO.test(voltar.split(/[?#]/)[0]) || !URL.canParse(voltar, BASE)) {
    return DESTINO_PADRAO;
  }
  const { origin, pathname, search, hash } = new URL(voltar, BASE);
  // Conferido de novo porque `/.//outro.site` só vira `//outro.site` depois de lido.
  return origin === BASE && !CAMINHO_AMBIGUO.test(pathname) ? pathname + search + hash : DESTINO_PADRAO;
}
