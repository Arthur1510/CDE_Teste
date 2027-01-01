import type { Disciplina } from "@/core/domain/disciplina";
import type { Equipe, OcupacaoDaEquipe } from "@/core/domain/equipe";
import { descreverPapel, type DescricaoDoPapel, type Membro } from "@/core/domain/membro";
import {
  abasDeConfiguracoes,
  exigirAba,
  menuExibido,
  type AbaDeConfiguracoes,
  type ItemDeMenu,
} from "@/core/domain/menu";
import {
  allowedActionsDaEquipe,
  allowedActionsDoConvite,
  allowedActionsDoMembro,
  allowedActionsDoProjeto,
  exigirAbrirProjeto,
  exigirVerApontamentos,
  exigirVerAprovacoes,
  exigirVerAuditoria,
  exigirVerAvisos,
  exigirVerDocumentos,
  type AcaoDaEquipe,
  type AcaoDoConvite,
  type AcaoDoMembro,
  type AcaoDoProjeto,
  type AllowedActions,
} from "@/core/domain/policies";
import type { Projeto } from "@/core/domain/projeto";
import type { MembroComPessoa } from "@/core/ports/projeto-repository";
import { contarApontamentosDoMenu } from "./contar-apontamentos";
import { contarAvisos } from "./contar-avisos";
import { mostrarConvite, type ConviteVisivel } from "./convidar-membro";
import { contarPedidosADecidir } from "./contar-pedidos";
import { acessarProjeto, type Contexto } from "./contexto";

export interface ProjetoAberto {
  readonly projeto: Projeto;
  readonly pessoa: { readonly nome: string; readonly email: string };
  /** Nulo para o administrador geral que não é membro. */
  readonly papel: DescricaoDoPapel | null;
  readonly menu: readonly ItemDeMenu[];
  /** O do sino. Nulo para quem não é membro, que não tem sino. */
  readonly avisosNaoLidos: number | null;
  readonly abas: readonly AbaDeConfiguracoes[];
  readonly allowedActions: AllowedActions<AcaoDoProjeto>;
}

type Tela = "DOCUMENTOS" | "APROVACOES" | "APONTAMENTOS" | "AUDITORIA" | "AVISOS" | AbaDeConfiguracoes;

/** Porta de entrada de toda rota `/p/[projetoId]`: tela fora do alcance é inexistente, e não negada. */
export const abrirProjeto = (
  contexto: Contexto,
  { projetoId, tela }: { projetoId: string; tela?: Tela },
): Promise<ProjetoAberto> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirAbrirProjeto(acesso);
    if (tela === "DOCUMENTOS") exigirVerDocumentos(acesso);
    else if (tela === "APROVACOES") exigirVerAprovacoes(acesso);
    else if (tela === "APONTAMENTOS") exigirVerApontamentos(acesso);
    else if (tela === "AUDITORIA") exigirVerAuditoria(acesso);
    else if (tela === "AVISOS") exigirVerAvisos(acesso);
    else if (tela) exigirAba(acesso, tela);

    const [pedidosPendentes, apontamentosPendentes, avisosNaoLidos] = await Promise.all([
      contarPedidosADecidir(repositorios, acesso),
      contarApontamentosDoMenu(repositorios, acesso),
      contarAvisos(repositorios, contexto, acesso),
    ]);

    return {
      projeto,
      pessoa: { nome: usuario.nome, email: usuario.email },
      papel: acesso.membro && descreverPapel(acesso.membro.papel),
      menu: menuExibido(acesso, {
        APROVACOES: pedidosPendentes,
        APONTAMENTOS: apontamentosPendentes,
      }),
      avisosNaoLidos,
      abas: abasDeConfiguracoes(acesso),
      allowedActions: allowedActionsDoProjeto(acesso),
    };
  });

export interface EquipeDoProjeto extends OcupacaoDaEquipe {
  readonly equipe: Equipe;
  readonly disciplinas: readonly Disciplina[];
  readonly allowedActions: AllowedActions<AcaoDaEquipe>;
}

export interface PessoasDoProjeto {
  /** Todas as do projeto; `equipeId` nulo indica as livres. */
  readonly disciplinas: readonly Disciplina[];
  readonly equipes: readonly EquipeDoProjeto[];
  readonly membros: readonly (MembroComPessoa & {
    readonly papel: DescricaoDoPapel;
    readonly allowedActions: AllowedActions<AcaoDoMembro>;
  })[];
  readonly convites: readonly (ConviteVisivel & { readonly allowedActions: AllowedActions<AcaoDoConvite> })[];
}

/** O conteúdo das abas Equipes e Membros. */
export const listarPessoas = (contexto: Contexto, projetoId: string): Promise<PessoasDoProjeto> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirAba(acesso, "MEMBROS");

    const disciplinas = await projetos.disciplinas(projeto.id);
    const equipes = await projetos.equipes(projeto.id);
    const membros = await projetos.membrosAtivos(projeto.id);
    const convites = await projetos.convitesPendentes(projeto.id);
    const vinculos: Membro[] = membros.map(({ membro }) => membro);

    return {
      disciplinas,
      equipes: equipes.map((equipe) => {
        const ocupacao = {
          membrosAtivos: vinculos.filter(({ equipeId }) => equipeId === equipe.id).length,
          convitesPendentes: convites.filter(({ equipeId }) => equipeId === equipe.id).length,
        };
        return {
          equipe,
          ...ocupacao,
          disciplinas: disciplinas.filter(({ equipeId }) => equipeId === equipe.id),
          allowedActions: allowedActionsDaEquipe(acesso, ocupacao),
        };
      }),
      membros: membros.map(({ membro, pessoa }) => ({
        membro,
        pessoa,
        papel: descreverPapel(membro.papel),
        allowedActions: allowedActionsDoMembro(acesso, membro, vinculos),
      })),
      convites: convites.map((convite) => ({
        ...mostrarConvite(convite, contexto.agora),
        allowedActions: allowedActionsDoConvite(acesso, convite, contexto.agora),
      })),
    };
  });
