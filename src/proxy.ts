import { NextResponse, type NextRequest } from "next/server";
import { lerCabecalhos } from "@/app/_servidor/requisicao";
import { renovarSessao, type CookieGravado } from "@/infra/container";

/** Só renova a sessão. Não é a barreira de acesso: cada página e cada action confere por si. */
export async function proxy(request: NextRequest) {
  const gravados: CookieGravado[] = [];
  const cabecalhos = new Headers();
  await renovarSessao({
    ...lerCabecalhos(request.headers),
    cookies: {
      ler: () => request.cookies.getAll(),
      gravar(novos, contraCache = {}) {
        // Na requisição, para a página já ler a sessão nova; na resposta, para o navegador guardá-la.
        for (const { name, value } of novos) request.cookies.set(name, value);
        gravados.push(...novos);
        for (const [nome, valor] of Object.entries(contraCache)) cabecalhos.set(nome, valor);
      },
    },
  });

  const resposta = NextResponse.next({ request });
  for (const { name, value, options } of gravados) resposta.cookies.set(name, value, options);
  cabecalhos.forEach((valor, nome) => resposta.headers.set(nome, valor));
  return resposta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
