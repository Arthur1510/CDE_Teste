import { publicarRevisao as publicar } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import { revisaoArquivada, revisaoPublicada } from "@/core/domain/eventos";
import { exigirPublicar } from "@/core/domain/policies";
import { pedidoAprovado, temConteudoProprio } from "@/core/domain/submissao";
import { mudarDocumentos } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { decidirEmLote, type RelatarFalha, type ResultadoDoItem } from "./decidir-em-lote";
import { registrarEventos } from "./registrar-eventos";

export interface RevisaoAPublicar {
  readonly documentoId: string;
  readonly revisaoId: string;
}

/**
 * A revisão passa a `PUBLICADO`, e a que estava nele vai para Arquivado. Uma mais nova em `WIP` e o pedido dela não
 * mudam. `ressalvas`: nulas em "Publicar"; em branco são recusadas.
 */
export const publicarRevisao = (
  contexto: Contexto,
  dados: RevisaoAPublicar & { readonly projetoId: string; readonly ressalvas: string | null },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, usuarios } = repositorios;
    const { usuario, acesso, escopo } = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto?.revisoes.some(({ id }) => id === dados.revisaoId)) throw naoEncontrado();
    exigirPublicar(acesso);

    const { documento } = aberto;
    const lidas = await documentos.semEscopo.revisoes(documento.id);
    const { revisao, arquivos, submissoes } = lidas.find((lida) => lida.revisao.id === dados.revisaoId)!;
    const quemPublicou = revisao.publicadaPor === null ? null : await usuarios.porId(revisao.publicadaPor);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    const { publicada, arquivada } = publicar(
      revisao,
      lidas.map((lida) => lida.revisao),
      { ressalvas: dados.ressalvas, quemPublicou: quemPublicou?.nome ?? null },
      por,
    );
    // Antes da nova: o banco só aceita uma publicada por documento.
    if (arquivada) await documentos.salvarRevisao(documento, arquivada);
    await documentos.salvarRevisao(documento, publicada);
    const conteudoProprio = temConteudoProprio(usuario.id, pedidoAprovado(submissoes), revisao, arquivos);
    await registrarEventos(
      repositorios,
      revisaoPublicada(documento, { publicada, conteudoProprio }, por),
      ...(arquivada ? [revisaoArquivada(documento, { arquivada, nova: publicada, saiuDe: "PUBLICADO" }, por)] : []),
    );
  });

/** Sem ressalvas: cada uma teria as suas. */
export const publicarEmLote = (
  contexto: Contexto,
  { projetoId, itens }: { readonly projetoId: string; readonly itens: readonly RevisaoAPublicar[] },
  relatar: RelatarFalha,
): Promise<ResultadoDoItem[]> =>
  decidirEmLote(contexto, {
    projetoId,
    exigir: exigirPublicar,
    itens,
    idDe: ({ revisaoId }) => revisaoId,
    decidir: (item) => publicarRevisao(contexto, { projetoId, ...item, ressalvas: null }),
    relatar,
  });
