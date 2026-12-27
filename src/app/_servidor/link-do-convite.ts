import type { LinkCriado } from "@/components/domain/LinkDoConvite";
import { lerRequisicao } from "./requisicao";
import type { Sessao } from "./sessao";

/** O token só existe nesta resposta: o banco guarda o hash. */
export async function criarLink(
  { validadeDoConviteEmDias }: Sessao,
  { email, token }: { email: string; token: string },
): Promise<LinkCriado> {
  const { origem } = await lerRequisicao();
  return { email, link: `${origem}/convite/${token}`, validadeEmDias: validadeDoConviteEmDias };
}
