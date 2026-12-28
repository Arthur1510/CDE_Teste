import { redirect } from "next/navigation";
import { quemEntrou } from "./_servidor/sessao";

export default async function PaginaInicial() {
  redirect((await quemEntrou()) ? "/projetos" : "/entrar");
}
