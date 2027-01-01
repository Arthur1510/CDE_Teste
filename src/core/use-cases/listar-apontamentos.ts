import {
  estaEmAberto,
  estaVencido,
  type PrioridadeDoApontamento,
  type StatusDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import { diaDoBrasil } from "@/core/domain/dia";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDoApontamento,
  allowedActionsDosApontamentos,
  type AcaoDoApontamento,
  type AcaoDosApontamentos,
  type AllowedActions,
} from "@/core/domain/policies";
import type {
  FiltrosDeApontamentos,
  OrdemDeApontamentos,
  PaginaPedidaDeApontamentos,
} from "@/core/ports/apontamento-repository";
import type { ChaveDefinitiva } from "@/core/ports/storage-gateway";
import type { ContextoDeLeituraDeApontamento } from "./abrir-apontamento";
import {
  acessarApontamentos,
  carregarDocumentoRelacionadoVisivel,
  carregarResumoDeRevisoes,
  filtrarPosicaoParaLeitor,
  montarEscopoDeDocumentos,
  type DocumentoRelacionadoVisivel,
} from "./acessar-apontamentos";
import { VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS } from "./emitir-download";

export const APONTAMENTOS_POR_PAGINA = 50;

export interface ItemDaListaDeApontamentos {
  readonly id: string;
  readonly disciplina: {
    readonly id: string;
    readonly codigo: string;
    readonly nome: string;
    readonly equipeId: string | null;
    readonly equipeNome: string | null;
  };
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  readonly prancha: {
    readonly documentoId: string;
    readonly revisaoId: string;
    readonly codigo: string;
    readonly titulo: string;
    readonly rxx: string;
    readonly estadoDaRevisao: EstadoDaRevisao;
  } | null;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveis: readonly { readonly id: string; readonly nome: string }[];
  readonly titulo: string;
  readonly descricao: string | null;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly status: StatusDoApontamento;
  readonly prazo: string;
  readonly estaEmAberto: boolean;
  readonly estaVencido: boolean;
  readonly responsavel: { readonly id: string; readonly nome: string };
  readonly autor: { readonly id: string; readonly nome: string };
  /** Nulo se não há documento relacionado ou se o leitor não pode ver nenhuma revisão dele. */
  readonly documentoRelacionado: DocumentoRelacionadoVisivel | null;
  readonly temPosicaoVisivel: boolean;
  readonly totalComentarios: number;
  readonly totalImagens: number;
  /** URL assinada da primeira imagem anexada, emitida após conferir `escopoDeApontamentos`. */
  readonly miniaturaUrl?: string | null;
  readonly criadoEm: Date;
  readonly atualizadoEm: Date;
  readonly allowedActions: AllowedActions<AcaoDoApontamento>;
}

export interface ListaDeApontamentos {
  readonly total: number;
  readonly pagina: number;
  readonly porPagina: number;
  readonly itens: readonly ItemDaListaDeApontamentos[];
  readonly disciplinas: readonly {
    readonly id: string;
    readonly codigo: string;
    readonly nome: string;
    readonly equipeId: string | null;
    readonly equipeNome: string | null;
  }[];
  readonly equipes: readonly { readonly id: string; readonly nome: string }[];
  readonly responsaveis: readonly {
    readonly id: string;
    readonly nome: string;
    readonly equipeId: string | null;
  }[];
  readonly allowedActions: AllowedActions<AcaoDosApontamentos>;
}

export interface DadosListarApontamentos {
  readonly projetoId: string;
  readonly filtros?: Omit<FiltrosDeApontamentos, "hoje">;
  readonly ordem?: OrdemDeApontamentos;
  readonly sentido?: PaginaPedidaDeApontamentos["sentido"];
  readonly pagina?: number;
  readonly porPagina?: number;
}

/** Lista paginada de apontamentos com `escopoDeApontamentos`, filtros, enriquecimento e `allowedActions`. */
export async function listarApontamentos(
  contexto: ContextoDeLeituraDeApontamento,
  dados: DadosListarApontamentos,
): Promise<ListaDeApontamentos> {
  const lido = await contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, apontamentos, usuarios } = repositorios;
    const { projeto, acesso, escopo, disciplinas } = await acessarApontamentos(repositorios, contexto, dados.projetoId);

    const pagina = dados.pagina !== undefined && dados.pagina >= 1 ? Math.floor(dados.pagina) : 1;
    const porPagina =
      dados.porPagina !== undefined && dados.porPagina >= 1
        ? Math.min(Math.floor(dados.porPagina), 100)
        : APONTAMENTOS_POR_PAGINA;

    const filtros: FiltrosDeApontamentos = {
      ...(dados.filtros ?? { status: "EM_ABERTO" }),
      hoje: diaDoBrasil(contexto.agora),
    };
    const pedida: PaginaPedidaDeApontamentos = {
      ordem: dados.ordem ?? "PRAZO",
      sentido: dados.sentido ?? "CRESCENTE",
      pagina,
      porPagina,
    };

    const [resultado, equipes, membros] = await Promise.all([
      apontamentos.listar(escopo, filtros, pedida),
      projetos.equipes(projeto.id),
      projetos.membrosAtivos(projeto.id),
    ]);

    const equipePorId = new Map(equipes.map((equipe) => [equipe.id, equipe]));
    const disciplinaPorId = new Map(disciplinas.map((disciplina) => [disciplina.id, disciplina]));

    const pessoaIds = [
      ...new Set(
        resultado.itens.flatMap(({ apontamento }) => [apontamento.responsavelId, apontamento.autorId]),
      ),
    ];
    const nomesPorId = await usuarios.nomes(pessoaIds);

    const documentoOrigemIds = [
      ...new Set(
        resultado.itens
          .map(({ apontamento }) => apontamento.documentoId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const revisoesPorDoc = await carregarResumoDeRevisoes(repositorios, documentoOrigemIds);

    const precisaDeEscopoDoc = resultado.itens.some(
      ({ apontamento }) => apontamento.documentoRelacionadoId !== null || apontamento.posicao !== null,
    );
    const escopoDoc = precisaDeEscopoDoc
      ? await montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas)
      : null;

    const relacionadosIds = [
      ...new Set(
        resultado.itens
          .map(({ apontamento }) => apontamento.documentoRelacionadoId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const relacionadosVisiveis = new Map<string, DocumentoRelacionadoVisivel | null>(
      escopoDoc === null
        ? []
        : await Promise.all(
            relacionadosIds.map(
              async (id) => [id, await carregarDocumentoRelacionadoVisivel(repositorios, escopoDoc, id)] as const,
            ),
          ),
    );

    const itensComChave: readonly {
      readonly item: Omit<ItemDaListaDeApontamentos, "miniaturaUrl">;
      readonly primeiraImagemChave: ChaveDefinitiva | null;
    }[] = await Promise.all(
      resultado.itens.map(async ({ apontamento, totalComentarios, totalImagens, primeiraImagemChave = null }) => {
        const disciplina = disciplinaPorId.get(apontamento.disciplinaId)!;
        const revisaoOrigem =
          apontamento.documentoId !== null && apontamento.revisaoId !== null
            ? (revisoesPorDoc
                .get(apontamento.documentoId)
                ?.find(({ id }) => id === apontamento.revisaoId) ?? null)
            : null;
        const posicaoVisivel =
          escopoDoc !== null && apontamento.posicao !== null
            ? await filtrarPosicaoParaLeitor(repositorios, escopoDoc, acesso, disciplinas, apontamento)
            : null;

        return {
          primeiraImagemChave,
          item: {
            id: apontamento.id,
            disciplina: {
              id: disciplina.id,
              codigo: disciplina.codigo,
              nome: disciplina.nome,
              equipeId: disciplina.equipeId,
              equipeNome: disciplina.equipeId ? (equipePorId.get(disciplina.equipeId)?.nome ?? null) : null,
            },
            documentoId: apontamento.documentoId,
            revisaoId: apontamento.revisaoId,
            prancha:
              apontamento.documentoId !== null && apontamento.revisaoId !== null && revisaoOrigem !== null
                ? {
                    documentoId: apontamento.documentoId,
                    revisaoId: apontamento.revisaoId,
                    codigo: revisaoOrigem.codigo,
                    titulo: revisaoOrigem.titulo,
                    rxx: codigoDaRevisao(revisaoOrigem.numero),
                    estadoDaRevisao: revisaoOrigem.estado,
                  }
                : null,
            visibilidade: apontamento.visibilidade,
            equipesVisiveis: apontamento.equipesVisiveisIds
              .map((id) => equipePorId.get(id))
              .filter((equipe): equipe is NonNullable<typeof equipe> => Boolean(equipe))
              .map(({ id, nome }) => ({ id, nome })),
            titulo: apontamento.titulo,
            descricao: apontamento.descricao,
            pavimento: apontamento.pavimento,
            local: apontamento.local,
            prioridade: apontamento.prioridade,
            status: apontamento.status,
            prazo: apontamento.prazo,
            estaEmAberto: estaEmAberto(apontamento),
            estaVencido: estaVencido(apontamento, contexto.agora),
            responsavel: {
              id: apontamento.responsavelId,
              nome: nomesPorId.get(apontamento.responsavelId) ?? "Responsável",
            },
            autor: {
              id: apontamento.autorId,
              nome: nomesPorId.get(apontamento.autorId) ?? "Autor",
            },
            documentoRelacionado:
              apontamento.documentoRelacionadoId !== null
                ? (relacionadosVisiveis.get(apontamento.documentoRelacionadoId) ?? null)
                : null,
            temPosicaoVisivel: posicaoVisivel !== null,
            totalComentarios,
            totalImagens,
            criadoEm: apontamento.criadoEm,
            atualizadoEm: apontamento.atualizadoEm,
            allowedActions: allowedActionsDoApontamento(
              acesso,
              apontamento,
              disciplina,
              revisaoOrigem?.estado ?? null,
            ),
          },
        };
      }),
    );

    const responsaveis = membros
      .filter(({ membro }) => membro.papel === "COORDENADOR" || membro.papel === "PROJETISTA")
      .map(({ membro, pessoa }) => ({
        id: membro.usuarioId,
        nome: pessoa.nome,
        equipeId: membro.papel === "PROJETISTA" ? membro.equipeId : null,
      }));

    return {
      total: resultado.total,
      pagina,
      porPagina,
      itensComChave,
      disciplinas: disciplinas.map(({ id, codigo, nome, equipeId }) => ({
        id,
        codigo,
        nome,
        equipeId,
        equipeNome: equipeId ? (equipePorId.get(equipeId)?.nome ?? null) : null,
      })),
      equipes: equipes.map(({ id, nome }) => ({ id, nome })),
      responsaveis,
      allowedActions: allowedActionsDosApontamentos(acesso),
    };
  });

  // URLs assinadas sempre fora da transação do banco, e somente para itens já filtrados por `escopoDeApontamentos`.
  const armazenamento = contexto.armazenamento ?? null;
  const itens: ItemDaListaDeApontamentos[] = await Promise.all(
    lido.itensComChave.map(async ({ item, primeiraImagemChave }) => ({
      ...item,
      miniaturaUrl:
        armazenamento && primeiraImagemChave
          ? await armazenamento.createDownloadUrl(primeiraImagemChave, VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS)
          : null,
    })),
  );

  return {
    total: lido.total,
    pagina: lido.pagina,
    porPagina: lido.porPagina,
    itens,
    disciplinas: lido.disciplinas,
    equipes: lido.equipes,
    responsaveis: lido.responsaveis,
    allowedActions: lido.allowedActions,
  };
}
