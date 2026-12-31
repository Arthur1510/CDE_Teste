import type { EstadoDaRevisao } from "@/core/domain/documento";
import { mudancaDeAcesso, type AcessoMudado, type SituacaoDoAcesso } from "@/core/domain/mudanca-de-acesso";
import type { Repositorios } from "@/core/ports/unit-of-work";
import type { Contexto, ProjetoAcessado } from "./contexto";

export interface PessoaAfetada {
  readonly nome: string;
  /** Nula para quem não é projetista. */
  readonly equipe: string | null;
  /** Só os que passou, ou deixou, de ver. */
  readonly estados: readonly EstadoDaRevisao[];
}

/** Em ordem de nome. Quem ganha um estado e perde outro está nas duas listas. */
export interface MudancaInformada {
  readonly ganham: readonly PessoaAfetada[];
  readonly perdem: readonly PessoaAfetada[];
}

export const NINGUEM_AFETADO: MudancaInformada = { ganham: [], perdem: [] };

/** O que a tela mostra a quem mudou. Só para quem organiza ou coordena: diz quem alcança o WIP. */
export async function informarMudancaDeAcesso(
  { projetos }: Repositorios,
  { agora }: Contexto,
  { projeto }: ProjetoAcessado,
  antes: SituacaoDoAcesso,
  depois: SituacaoDoAcesso,
): Promise<MudancaInformada> {
  const membros = await projetos.membrosAtivos(projeto.id);
  const equipes = await projetos.equipes(projeto.id);
  const { ganham, perdem } = mudancaDeAcesso(
    membros.map(({ membro }) => membro),
    antes,
    depois,
    agora,
  );
  const mostrar = ({ membro, estados }: AcessoMudado): PessoaAfetada => ({
    nome: membros.find((outro) => outro.membro.id === membro.id)!.pessoa.nome,
    equipe: equipes.find(({ id }) => id === membro.equipeId)?.nome ?? null,
    estados,
  });
  return { ganham: ganham.map(mostrar), perdem: perdem.map(mostrar) };
}
