import { vincularPranchaAoApontamento, type PosicaoNaPrancha } from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoPranchaVinculada } from "@/core/domain/eventos";
import { exigirCriarApontamento, exigirEditarApontamento } from "@/core/domain/policies";
import {
  exigirPosicaoVisivelAoAtor,
  exigirRevisaoVisivel,
  montarEscopoDeDocumentos,
  travarParaApontamento,
} from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosVincularPranchaInput {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly documentoId: string;
  readonly revisaoId: string;
  readonly posicao?: PosicaoNaPrancha | null;
}

export interface PranchaVinculadaResultado {
  readonly apontamentoId: string;
}

/** Vincula uma prancha (documento + revisão + pino opcional) a um apontamento avulso. */
export const vincularPranchaApontamento = (
  contexto: Contexto,
  dados: DadosVincularPranchaInput,
): Promise<PranchaVinculadaResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirEditarApontamento(acesso, apontamento, disciplina);

    const escopoDoc = await montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas);
    const alvo = await exigirRevisaoVisivel(repositorios, escopoDoc, dados.documentoId, dados.revisaoId);

    // Se a revisão escolhida está em WIP, exige equipe da disciplina ou coordenação (Invariante 2).
    if (alvo.revisao.estado === "WIP") {
      const disciplinaDoDocumento = disciplinas.find(({ id }) => id === alvo.documento.disciplinaId)!;
      exigirCriarApontamento(acesso, disciplinaDoDocumento, "WIP");
    }

    if (dados.posicao !== undefined && dados.posicao !== null) {
      exigirPosicaoVisivelAoAtor(dados.posicao, escopoDoc, acesso, disciplina, alvo);
    }

    const atualizado = vincularPranchaAoApontamento(
      apontamento,
      {
        documento: alvo.documento,
        revisao: alvo.revisao,
        posicao: dados.posicao,
        arquivosDaRevisao: alvo.arquivos,
      },
      contexto.agora,
    );

    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(
      repositorios,
      apontamentoPranchaVinculada(
        {
          ...atualizado,
          documentoId: atualizado.documentoId!,
          revisaoId: atualizado.revisaoId!,
        },
        por,
      ),
    );
    return { apontamentoId: atualizado.id };
  });
