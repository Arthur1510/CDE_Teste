import type { Disciplina } from "@/core/domain/disciplina";
import type { Equipe } from "@/core/domain/equipe";
import { invalido, naoEncontrado } from "@/core/domain/erros";
import { acessoLiberado, acessoRemovido } from "@/core/domain/eventos";
import { descreverFase } from "@/core/domain/fase";
import {
  encerrarLiberacao,
  novaLiberacao,
  situacaoDaLiberacao,
  ultimoDiaDaLiberacao,
  type DestinatarioDaLiberacao,
  type EstadoLiberavel,
  type LiberacaoInformada,
  type LiberacaoPasta,
  type SituacaoDaLiberacao,
} from "@/core/domain/liberacao-pasta";
import { descreverPapel } from "@/core/domain/membro";
import { formaComparavel } from "@/core/domain/nome";
import type { Pasta } from "@/core/domain/pasta";
import {
  allowedActionsDaLiberacao,
  exigirLiberarAcesso,
  type AcaoDaLiberacao,
  type AllowedActions,
} from "@/core/domain/policies";
import {
  acessoPeloPapel,
  liberacoesDoLugar,
  type AcessoPeloPapel,
  type Lugar,
} from "@/core/domain/visibilidade";
import type { MembroComPessoa } from "@/core/ports/projeto-repository";
import {
  acessarDocumentos,
  exigirPasta,
  mudarDocumentos,
  pastasDaPessoa,
  type DocumentosAcessados,
} from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** Uma disciplina, com `fase` e `pastaId` nulos, uma fase dela ou uma subpasta. */
interface LugarInformado {
  readonly projetoId: string;
  readonly disciplinaId: string;
  readonly fase: string | null;
  readonly pastaId: string | null;
}

export interface QuemVePeloPapel extends Omit<AcessoPeloPapel, "soNasFases"> {
  /** O nome da equipe da disciplina, só em `EQUIPE`. */
  readonly equipe: string | null;
  /** Os nomes. Nula: em todas as do lugar. */
  readonly soNasFases: readonly string[] | null;
}

/** Uma equipe ou um membro ativo. */
export interface DestinatarioPossivel extends DestinatarioDaLiberacao {
  readonly nome: string;
  /** O nome do papel do membro. */
  readonly papel: string | null;
  /** A do projetista. */
  readonly equipe: string | null;
  /** Só se outro membro tem o mesmo nome, papel e equipe: sem ele, não haveria como escolher a pessoa certa. */
  readonly email: string | null;
}

export interface OrigemDaLiberacao {
  readonly nivel: "DISCIPLINA" | "FASE" | "SUBPASTA";
  readonly nome: string;
}

export interface LiberacaoVisivel {
  readonly id: string;
  readonly para: DestinatarioPossivel;
  readonly estados: readonly EstadoLiberavel[];
  /** Como `2027-01-15`. Vale até o fim dele, em Brasília. Nulo: sem prazo. */
  readonly ultimoDia: string | null;
  readonly situacao: Exclude<SituacaoDaLiberacao, "ENCERRADA">;
  /** O nível acima em que foi feita: removê-la muda o acesso lá também. Nula se é deste lugar. */
  readonly herdadaDe: OrigemDaLiberacao | null;
  readonly allowedActions: AllowedActions<AcaoDaLiberacao>;
}

export interface AcessoDaPasta {
  readonly peloPapel: readonly QuemVePeloPapel[];
  /** As deste lugar e depois as herdadas, cada grupo da mais antiga à mais nova. */
  readonly liberacoes: readonly LiberacaoVisivel[];
  /** As equipes e depois os membros, em ordem de nome. */
  readonly destinatarios: readonly DestinatarioPossivel[];
}

/** Só depois de `exigirLiberarAcesso`: a coordenação vê todas as pastas, e a recusa pode dizer o motivo. */
function exigirLugar(
  { disciplinas, estrutura }: DocumentosAcessados,
  pastas: readonly Pasta[],
  { disciplinaId, fase: faseInformada, pastaId }: LugarInformado,
): { readonly disciplina: Disciplina; readonly lugar: Lugar } {
  const disciplina = disciplinas.find(({ id }) => id === disciplinaId);
  if (!disciplina) throw naoEncontrado();
  const fase = estrutura.fasesPorDisciplina[disciplina.id]?.find((prevista) => prevista === faseInformada) ?? null;
  if (fase !== faseInformada) throw invalido(`Esta fase não está prevista para ${disciplina.nome}.`, "fase");
  if (pastaId !== null) {
    const pasta = exigirPasta(pastas, pastaId);
    if (pasta.disciplinaId !== disciplina.id || pasta.fase !== fase) {
      throw invalido("Esta subpasta é de outra disciplina ou fase.", "pastaId");
    }
  }
  return { disciplina, lugar: { disciplinaId: disciplina.id, fase, pastaId } };
}

function destinatariosPossiveis(
  equipes: readonly Equipe[],
  membros: readonly MembroComPessoa[],
): DestinatarioPossivel[] {
  const doMembro = ({ membro, pessoa }: MembroComPessoa) => ({
    tipo: "MEMBRO" as const,
    id: membro.id,
    nome: pessoa.nome,
    papel: descreverPapel(membro.papel).nome,
    equipe: equipes.find(({ id }) => id === membro.equipeId)?.nome ?? null,
  });
  const seLeem = ({ nome, papel, equipe }: ReturnType<typeof doMembro>) =>
    JSON.stringify([formaComparavel(nome), papel, equipe]);
  const iguais = Map.groupBy(membros, (membro) => seLeem(doMembro(membro)));
  return [
    ...equipes.map(({ id, nome }) => ({ tipo: "EQUIPE" as const, id, nome, papel: null, equipe: null, email: null })),
    ...membros.map((membro) => {
      const mostrado = doMembro(membro);
      return { ...mostrado, email: iguais.get(seLeem(mostrado))!.length > 1 ? membro.pessoa.email : null };
    }),
  ];
}

function origemDaLiberacao(
  { fase, pastaId }: LiberacaoPasta,
  lugar: Lugar,
  disciplina: Disciplina,
  pastas: readonly Pasta[],
): OrigemDaLiberacao | null {
  if (fase === lugar.fase && pastaId === lugar.pastaId) return null;
  if (pastaId !== null) return { nivel: "SUBPASTA", nome: pastas.find(({ id }) => id === pastaId)!.nome };
  return fase === null
    ? { nivel: "DISCIPLINA", nome: disciplina.nome }
    : { nivel: "FASE", nome: descreverFase(fase).nome };
}

/** O painel "Acesso à pasta". Só para a coordenação. */
export const consultarAcesso = (contexto: Contexto, dados: LugarInformado): Promise<AcessoDaPasta> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const acessado = await acessarDocumentos(repositorios, contexto, dados.projetoId);
    const { acesso, projeto, disciplinas, estrutura } = acessado;
    exigirLiberarAcesso(acesso);
    const pastas = await pastasDaPessoa(repositorios, acessado);
    const { disciplina, lugar } = exigirLugar(acessado, pastas, dados);

    const equipes = await projetos.equipes(projeto.id);
    const destinatarios = destinatariosPossiveis(equipes, await projetos.membrosAtivos(projeto.id));
    const equipe = equipes.find(({ id }) => id === disciplina.equipeId)?.nome ?? null;
    const previstas = estrutura.fasesPorDisciplina[disciplina.id] ?? [];
    const dadosDoPapel = { disciplinasDoProjeto: disciplinas, fasesDaObra: estrutura.fasesDaObra };

    const mostrar = (liberacao: LiberacaoPasta): LiberacaoVisivel[] => {
      const situacao = situacaoDaLiberacao(liberacao, contexto.agora);
      const { tipo, id } = liberacao.para;
      const para = destinatarios.find((possivel) => possivel.tipo === tipo && possivel.id === id);
      // A de quem saiu, ou de uma equipe excluída, já não dá acesso a ninguém, e nem a volta da pessoa a recupera.
      if (!para || situacao === "ENCERRADA") return [];
      return [
        {
          id: liberacao.id,
          para,
          estados: liberacao.estados,
          ultimoDia: ultimoDiaDaLiberacao(liberacao),
          situacao,
          herdadaDe: origemDaLiberacao(liberacao, lugar, disciplina, pastas),
          allowedActions: allowedActionsDaLiberacao(acesso, liberacao),
        },
      ];
    };
    const liberacoes = liberacoesDoLugar(await projetos.liberacoes(projeto.id), lugar, pastas).flatMap(mostrar);
    return {
      peloPapel: acessoPeloPapel(lugar, previstas, dadosDoPapel).map(({ quem, estados, soNasFases }) => ({
        quem,
        equipe: quem === "EQUIPE" ? equipe : null,
        estados,
        soNasFases: soNasFases && soNasFases.map((fase) => descreverFase(fase).nome),
      })),
      liberacoes: [
        ...liberacoes.filter(({ herdadaDe }) => herdadaDe === null),
        ...liberacoes.filter(({ herdadaDe }) => herdadaDe !== null),
      ],
      destinatarios,
    };
  });

export const liberarAcesso = (
  contexto: Contexto,
  dados: LugarInformado & Pick<LiberacaoInformada, "para" | "estados" | "ultimoDia">,
): Promise<{ readonly liberacaoId: string }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const acessado = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const { acesso, projeto, usuario, dadosDaVisibilidade } = acessado;
    // Antes de olhar o lugar: a recusa é a mesma para qualquer um, e quem não coordena não descobre qual existe.
    exigirLiberarAcesso(acesso);
    const { lugar } = exigirLugar(acessado, dadosDaVisibilidade.pastas, dados);

    const { tipo, id } = dados.para;
    const existentes =
      tipo === "EQUIPE"
        ? await projetos.equipes(projeto.id)
        : (await projetos.membrosAtivos(projeto.id)).map(({ membro }) => membro);
    if (!existentes.some((existente) => existente.id === id)) throw naoEncontrado();

    const liberacao = novaLiberacao(
      {
        ...lugar,
        projetoId: projeto.id,
        para: { tipo, id },
        estados: dados.estados,
        ultimoDia: dados.ultimoDia,
        liberadaPor: usuario.id,
      },
      dadosDaVisibilidade.liberacoes,
      contexto.agora,
    );
    await projetos.salvarLiberacao(liberacao);
    await registrarEventos(repositorios, acessoLiberado(liberacao, { usuarioId: usuario.id, agora: contexto.agora }));
    return { liberacaoId: liberacao.id };
  });

/** Também a vencida. Vale na próxima consulta; uma URL já emitida continua até expirar (ADR-009). */
export const removerAcesso = (
  contexto: Contexto,
  dados: { projetoId: string; liberacaoId: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { acesso, usuario, dadosDaVisibilidade } = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    exigirLiberarAcesso(acesso);
    // Só as em aberto deste projeto: a encerrada é igual à que nunca existiu.
    const antes = dadosDaVisibilidade.liberacoes.find(({ id }) => id === dados.liberacaoId);
    if (!antes) throw naoEncontrado();
    await repositorios.projetos.salvarLiberacao(encerrarLiberacao(antes, contexto.agora));
    await registrarEventos(repositorios, acessoRemovido(antes, { usuarioId: usuario.id, agora: contexto.agora }));
  });
