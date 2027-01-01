import { exigirAlteracaoDeImagens } from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoImagemRemovida } from "@/core/domain/eventos";
import { exigirEditarApontamento } from "@/core/domain/policies";
import type { ChaveDefinitiva, IStorageGateway } from "@/core/ports/storage-gateway";
import { travarParaApontamento } from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface ContextoRemoverImagem extends Contexto {
  readonly armazenamento?: IStorageGateway | null;
}

export interface DadosRemoverImagemApontamento {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly imagemId: string;
}

/** Remove imagem do apontamento na transação, grava evento e descarta objeto do storage após o commit. */
export async function removerImagemApontamento(
  contexto: ContextoRemoverImagem,
  dados: DadosRemoverImagemApontamento,
): Promise<void> {
  const removida = await contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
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
    exigirAlteracaoDeImagens(apontamento);

    const apagada = await apontamentos.removerImagem(projeto.id, apontamento.id, dados.imagemId);
    if (!apagada) throw naoEncontrado();

    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoImagemRemovida(apontamento, apagada, por));
    return apagada;
  });

  if (contexto.armazenamento) {
    await Promise.allSettled([
      contexto.armazenamento.discardObject(removida.chaveStorage as ChaveDefinitiva),
    ]);
  }
}
