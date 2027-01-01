import type { Disciplina } from "@/core/domain/disciplina";
import type { Arquivo, Documento, Revisao } from "@/core/domain/documento";
import {
  novoApontamentoDeProjeto,
  type PosicaoNaPrancha,
  type PrioridadeDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import { invalido } from "@/core/domain/erros";
import { apontamentoCriado } from "@/core/domain/eventos";
import { exigirCriarApontamento, vinculoAtivo } from "@/core/domain/policies";
import {
  exigirPosicaoVisivelAoAtor,
  exigirRevisaoVisivel,
  montarEscopoDeDocumentos,
  travarParaApontamento,
  validarDocumentoRelacionado,
} from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosCriarApontamento {
  readonly projetoId: string;
  readonly disciplinaId?: string;
  readonly documentoId?: string | null;
  readonly revisaoId?: string | null;
  readonly titulo: string;
  readonly descricao?: string | null;
  readonly pavimento: string;
  readonly local?: string | null;
  readonly prioridade?: PrioridadeDoApontamento;
  readonly responsavelId: string;
  readonly prazo: string;
  readonly visibilidade?: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds?: readonly string[];
  readonly posicao?: PosicaoNaPrancha | null;
  readonly documentoRelacionadoId?: string | null;
}

export interface ApontamentoCriado {
  readonly apontamentoId: string;
}

/** Cria apontamento avulso (com `disciplinaId`) ou vinculado a uma prancha (`documentoId` + `revisaoId`). */
export const criarApontamento = (
  contexto: Contexto,
  dados: DadosCriarApontamento,
): Promise<ApontamentoCriado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, apontamentos } = repositorios;
    const { projeto, usuario, acesso, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const documentoId = dados.documentoId ?? null;
    const revisaoId = dados.revisaoId ?? null;
    if ((documentoId === null) !== (revisaoId === null)) {
      throw invalido("Para vincular uma prancha, informe o documento e a revisão juntos.", "revisaoId");
    }

    const precisaDeEscopoDoc = documentoId !== null || (dados.documentoRelacionadoId ?? null) !== null;
    const escopoDoc = precisaDeEscopoDoc
      ? await montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas)
      : null;

    let documento: Documento | null = null;
    let revisao: Revisao | null = null;
    let arquivosDaRevisao: readonly Arquivo[] = [];
    let disciplina: Disciplina | null = null;

    if (documentoId !== null && revisaoId !== null && escopoDoc !== null) {
      const alvo = await exigirRevisaoVisivel(repositorios, escopoDoc, documentoId, revisaoId);
      documento = alvo.documento;
      revisao = alvo.revisao;
      arquivosDaRevisao = alvo.arquivos;

      const disciplinaDoDocumento = disciplinas.find(({ id }) => id === alvo.documento.disciplinaId)!;
      exigirCriarApontamento(acesso, disciplinaDoDocumento, revisao.estado);

      disciplina =
        dados.disciplinaId !== undefined
          ? (disciplinas.find(({ id }) => id === dados.disciplinaId) ?? null)
          : disciplinaDoDocumento;

      if (dados.posicao !== undefined && dados.posicao !== null) {
        exigirPosicaoVisivelAoAtor(dados.posicao, escopoDoc, acesso, disciplinaDoDocumento, alvo);
      }
    } else {
      disciplina = dados.disciplinaId
        ? (disciplinas.find(({ id }) => id === dados.disciplinaId) ?? null)
        : null;
      if (disciplina) {
        exigirCriarApontamento(acesso, disciplina, null);
      }
    }

    const documentoRelacionadoId =
      escopoDoc !== null
        ? await validarDocumentoRelacionado(
            repositorios,
            escopoDoc,
            dados.documentoRelacionadoId,
            documento?.id ?? null,
          )
        : null;

    const [equipes, membros] = await Promise.all([
      projetos.equipes(projeto.id),
      projetos.membrosAtivos(projeto.id),
    ]);
    const responsavel = membros.find(({ membro }) => membro.usuarioId === dados.responsavelId)?.membro ?? null;
    const por = { usuarioId: usuario.id, agora: contexto.agora };

    const apontamento = novoApontamentoDeProjeto(
      {
        projetoId: projeto.id,
        disciplina,
        documento,
        revisao,
        arquivosDaRevisao,
        titulo: dados.titulo,
        descricao: dados.descricao,
        pavimento: dados.pavimento,
        local: dados.local,
        prioridade: dados.prioridade,
        prazo: dados.prazo,
        visibilidade: dados.visibilidade,
        equipesVisiveisIds: dados.equipesVisiveisIds,
        equipesDoProjetoIds: new Set(equipes.map(({ id }) => id)),
        posicao: dados.posicao,
        documentoRelacionadoId,
        responsavel,
        criador: vinculoAtivo(acesso)!,
      },
      por,
    );

    await apontamentos.salvar(apontamento);
    await registrarEventos(repositorios, apontamentoCriado(apontamento, por));
    return { apontamentoId: apontamento.id };
  });
