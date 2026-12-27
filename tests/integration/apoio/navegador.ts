import type { CookieGravado, Requisicao } from "@/infra/requisicao";

/** Os cookies de uma pessoa, que passam de uma requisição para a outra. */
export function abrirNavegador(ajustes: Partial<Omit<Requisicao, "cookies">> = {}) {
  const cookies = new Map<string, string>();
  const gravados: CookieGravado[] = [];

  const requisicao: Requisicao = {
    cookies: {
      ler: () => [...cookies].map(([name, value]) => ({ name, value })),
      gravar(novos) {
        for (const cookie of novos) {
          gravados.push(cookie);
          if (cookie.options.maxAge === 0) cookies.delete(cookie.name);
          else cookies.set(cookie.name, cookie.value);
        }
      },
    },
    https: false,
    origem: "http://localhost:3000",
    ip: null,
    ...ajustes,
  };

  return {
    requisicao,
    cookies,
    /** Tudo o que o servidor mandou gravar, com as opções. */
    gravados,
    /** Outro navegador com os mesmos cookies, como quem os copiou. */
    copiar() {
      const copia = abrirNavegador(ajustes);
      cookies.forEach((valor, nome) => copia.cookies.set(nome, valor));
      return copia;
    },
  };
}

export type Navegador = ReturnType<typeof abrirNavegador>;
