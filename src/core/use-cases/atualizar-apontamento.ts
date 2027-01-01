import {
  atualizarApontamentoDeProjeto,
  type PosicaoNaPrancha,
  type PrioridadeDoApontamento,
} from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoAtualizado } from "@/core/domain/eventos";
import { exigirEditarApontamento } from "@/core/domain/policies";
import {
  exigirPosicaoVisivelAoAtor,
  exigirRevisaoVisivel,
  montarEscopoDeDocumentos,
  travarParaApontamento,
  validarDocumentoRelacionado,
} from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosAtualizarApontamentoInput {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly titulo?: string;
  readonly descricao?: string | null;
  readonly pavimento?: string;
  readonly local?: string | null;
  readonly prioridade?: PrioridadeDoApontamento;
  readonly prazo?: string;
  readonly responsavelId?: string;
  readonly posicao?: PosicaoNaPrancha | null;
  readonly documentoRelacionadoId?: string | null;
}

export interface ApontamentoAtualizadoResultado {
  readonly apontamentoId: string;
}

/** Edita campos, responsável, pino na prancha e/ou documento relacionado enquanto não `ENCERRADO`. */
export const atualizarApontamento = (
  contexto: Contexto,
  dados: DadosAtualizarApontamentoInput,
): Promise<ApontamentoAtualizadoResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, apontamentos } = repositorios;
    const { projeto, usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirEditarApontamento(acesso, apontamento, disciplina);

    const precisaDeEscopoDoc =
      (dados.posicao !== undefined && dados.posicao !== null && apontamento.revisaoId !== null) ||
      (dados.documentoRelacionadoId !== undefined && dados.documentoRelacionadoId !== null);
    const escopoDoc = precisaDeEscopoDoc
      ? await montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas)
      : null;

    let arquivosDaRevisao = undefined;
    if (
      dados.posicao !== undefined &&
      dados.posicao !== null &&
      apontamento.documentoId !== null &&
      apontamento.revisaoId !== null &&
      escopoDoc !== null
    ) {
      const alvo = await exigirRevisaoVisivel(repositorios, escopoDoc, apontamento.documentoId, apontamento.revisaoId);
      exigirPosicaoVisivelAoAtor(dados.posicao, escopoDoc, acesso, disciplina, alvo);
      arquivosDaRevisao = alvo.arquivos;
    }

    let documentoRelacionadoId = dados.documentoRelacionadoId;
    if (dados.documentoRelacionadoId !== undefined && dados.documentoRelacionadoId !== null && escopoDoc !== null) {
      documentoRelacionadoId = await validarDocumentoRelacionado(
        repositorios,
        escopoDoc,
        dados.documentoRelacionadoId,
        apontamento.documentoId,
      );
    }

    let responsavel = undefined;
    if (dados.responsavelId !== undefined) {
      const membros = await projetos.membrosAtivos(projeto.id);
      responsavel = membros.find(({ membro }) => membro.usuarioId === dados.responsavelId)?.membro ?? null;
    }

    const atualizado = atualizarApontamentoDeProjeto(
      apontamento,
      disciplina,
      {
        titulo: dados.titulo,
        descricao: dados.descricao,
        pavimento: dados.pavimento,
        local: dados.local,
        prioridade: dados.prioridade,
        prazo: dados.prazo,
        responsavel,
        posicao: dados.posicao,
        arquivosDaRevisao,
        documentoRelacionadoId,
      },
      contexto.agora,
    );

    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoAtualizado(apontamento, atualizado, por));
    return { apontamentoId: atualizado.id };
  });
