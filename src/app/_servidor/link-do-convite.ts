import type { ConviteEntregue } from "@/components/domain/LinkDoConvite";
import { enderecoDoConvite, type EntradaNoProjeto } from "@/core/domain/mensagem-do-convite";
import { enviarConvite } from "@/core/use-cases/enviar-convite";
import { lerRequisicao } from "./requisicao";
import type { Sessao } from "./sessao";

const relatar = (motivo: string) => console.error(`O e-mail do convite não foi enviado (${motivo}).`);

/** O token só existe nesta resposta e no e-mail: o banco guarda o hash. */
export async function entregarConvite(
  { correio, validadeDoConviteEmDias }: Sessao,
  entrada: EntradaNoProjeto,
): Promise<ConviteEntregue> {
  const { para, convite } = entrada;
  const site = correio?.enderecoDoSite ?? (await lerRequisicao()).origem;
  return {
    email: para,
    link: convite && enderecoDoConvite(site, convite.token),
    validadeEmDias: validadeDoConviteEmDias,
    emailEnviado: await enviarConvite(correio, entrada, relatar),
  };
}
