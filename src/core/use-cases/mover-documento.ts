import { naoEncontrado } from "@/core/domain/erros";
import { documentoMovido } from "@/core/domain/eventos";
import { moverDocumento as moverPara } from "@/core/domain/pasta";
import { exigirOrganizarPasta } from "@/core/domain/policies";
import { exigirPasta, mudarDocumentos, pastasDaPessoa } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { informarMudancaDeAcesso, NINGUEM_AFETADO, type MudancaInformada } from "./informar-mudanca-de-acesso";
import { registrarEventos } from "./registrar-eventos";

/** `destinoId` nulo: solto na fase. */
export const moverDocumento = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string; destinoId: string | null },
): Promise<MudancaInformada> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const acessado = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const aberto = await documentos.abrir(acessado.escopo, dados.documentoId);
    if (!aberto) throw naoEncontrado();
    const antes = aberto.documento;
    // Antes de olhar o destino: quem não organiza não pode descobrir se ele existe.
    exigirOrganizarPasta(acessado.acesso, acessado.disciplinas.find(({ id }) => id === antes.disciplinaId)!);
    if (dados.destinoId === antes.pastaId) return NINGUEM_AFETADO;

    const destino =
      dados.destinoId === null ? null : exigirPasta(await pastasDaPessoa(repositorios, acessado), dados.destinoId);
    const depois = moverPara(antes, destino);
    const revisoes = (await documentos.semEscopo.revisoes(antes.id)).map(({ revisao }) => revisao);
    await documentos.moverDocumento(depois);
    await registrarEventos(
      repositorios,
      documentoMovido(antes, depois, { usuarioId: acessado.usuario.id, agora: contexto.agora }),
    );
    const situacao = (documento: typeof antes) => ({
      dados: acessado.dadosDaVisibilidade,
      documentos: [{ documento, revisoes }],
    });
    return informarMudancaDeAcesso(repositorios, contexto, acessado, situacao(antes), situacao(depois));
  });
