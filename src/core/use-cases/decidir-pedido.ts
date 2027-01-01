import {
  membroEnxergaApontamento,
  normalizarVisibilidade,
  resolverApontamento,
} from "@/core/domain/apontamento";
import { compartilharRevisao } from "@/core/domain/documento";
import {
  apontamentoStatusAlterado,
  apontamentoVisibilidadeAlterada,
  pedidoDevolvido,
  revisaoArquivada,
  revisaoCompartilhada,
  type EventoDeApontamento,
} from "@/core/domain/eventos";
import { exigirDecidir } from "@/core/domain/policies";
import {
  aprovarPedido as aprovar,
  devolverPedido as devolver,
  lerMotivoDaDevolucao,
  temConteudoProprio,
} from "@/core/domain/submissao";
import { acessarPedido, type DadosDoPedido, type PedidoAcessado } from "./acessar-pedido";
import type { Contexto } from "./contexto";
import { decidirEmLote, type RelatarFalha, type ResultadoDoItem } from "./decidir-em-lote";
import { registrarEventos } from "./registrar-eventos";

const conteudoProprio = ({ por, submissao, revisao, arquivos }: PedidoAcessado) =>
  temConteudoProprio(por.usuarioId, submissao, revisao, arquivos);

/** A revisão passa a `COMPARTILHADO`, e a que estava nele vai para Arquivado. A publicada não muda. */
export const aprovarPedido = (contexto: Contexto, dados: DadosDoPedido): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos, apontamentos } = repositorios;
    const pedido = await acessarPedido(repositorios, contexto, dados, exigirDecidir);
    const { documento, por } = pedido;
    const submissao = aprovar(pedido.submissao, por, pedido.quemDecidiu);
    const { compartilhada, arquivada } = compartilharRevisao(pedido.revisao, pedido.revisoes, por.agora);
    // Antes da nova: o banco só aceita uma compartilhada por documento.
    if (arquivada) await documentos.salvarRevisao(documento, arquivada);
    await documentos.salvarRevisao(documento, compartilhada);
    await documentos.salvarSubmissao(submissao);

    const eventosDeApontamentos: EventoDeApontamento[] = [];
    const destinos = await apontamentos.destinosDoPedido(submissao.id);
    if (destinos.length > 0) {
      const [encontrados, equipes, membros, disciplinas] = await Promise.all([
        apontamentos.semEscopo.porIds(
          documento.projetoId,
          destinos.map(({ apontamentoId }) => apontamentoId),
        ),
        projetos.equipes(documento.projetoId),
        projetos.membrosAtivos(documento.projetoId),
        projetos.disciplinas(documento.projetoId),
      ]);
      const porId = new Map(encontrados.map((item) => [item.id, item]));
      const equipesAtivasIds = new Set(equipes.map(({ id }) => id));
      const membrosPorUsuarioId = new Map(membros.map(({ membro }) => [membro.usuarioId, membro]));
      const disciplinasPorId = new Map(disciplinas.map((disciplina) => [disciplina.id, disciplina]));

      // Destinos desatualizados (encerrado, equipe excluída, responsável removido) degradam sem bloquear a aprovação.
      for (const destino of destinos) {
        const atual = porId.get(destino.apontamentoId);
        if (!atual) continue;

        if (destino.destino === "RESOLVER") {
          if (atual.status !== "ABERTO" && atual.status !== "EM_ANDAMENTO") continue;
          const revisaoDaResolucao = atual.documentoId === documento.id ? compartilhada : null;
          const resolvido = resolverApontamento(atual, por.agora, revisaoDaResolucao);
          await apontamentos.salvar(resolvido);
          eventosDeApontamentos.push(apontamentoStatusAlterado(atual, resolvido, por));
          continue;
        }

        if (atual.status === "ENCERRADO" || atual.visibilidade !== "INTERNO") continue;
        const disciplina = disciplinasPorId.get(atual.disciplinaId);
        if (!disciplina) continue;

        const equipesRestantes = destino.novasEquipesIds.filter((id) => equipesAtivasIds.has(id));
        const normalizada = normalizarVisibilidade(
          destino.novaVisibilidade,
          equipesRestantes,
          disciplina.equipeId,
          equipesAtivasIds,
        );

        let responsavelId = atual.responsavelId;
        if (destino.novoResponsavelId !== null) {
          const candidato = membrosPorUsuarioId.get(destino.novoResponsavelId) ?? null;
          if (
            candidato !== null &&
            (candidato.papel === "COORDENADOR" || candidato.papel === "PROJETISTA") &&
            membroEnxergaApontamento(candidato, documento.projetoId, disciplina.equipeId, normalizada)
          ) {
            responsavelId = candidato.usuarioId;
          }
        }

        const mudouVisibilidade =
          normalizada.visibilidade !== atual.visibilidade ||
          normalizada.equipesVisiveisIds.length !== atual.equipesVisiveisIds.length ||
          normalizada.equipesVisiveisIds.some((id, indice) => atual.equipesVisiveisIds[indice] !== id);
        if (!mudouVisibilidade && responsavelId === atual.responsavelId) continue;

        const atualizado = {
          ...atual,
          visibilidade: normalizada.visibilidade,
          equipesVisiveisIds: normalizada.equipesVisiveisIds,
          responsavelId,
          atualizadoEm: por.agora,
        };
        await apontamentos.salvar(atualizado);
        eventosDeApontamentos.push(apontamentoVisibilidadeAlterada(atual, atualizado, por));
      }
    }

    const decisao = { revisao: compartilhada, submissao, conteudoProprio: conteudoProprio(pedido) };
    await registrarEventos(
      repositorios,
      revisaoCompartilhada(documento, decisao, por),
      ...(arquivada
        ? [revisaoArquivada(documento, { arquivada, nova: compartilhada, saiuDe: "COMPARTILHADO" }, por)]
        : []),
      ...eventosDeApontamentos,
    );
  });

/** A revisão segue em `WIP`. A versão devolvida se encerra: o próximo arquivo do mesmo RXX abre outra. */
export const devolverPedido = (contexto: Contexto, dados: DadosDoPedido & { motivo: string }): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const pedido = await acessarPedido(repositorios, contexto, dados, exigirDecidir);
    const { documento, revisao, por } = pedido;
    const submissao = devolver(pedido.submissao, dados.motivo, por, pedido.quemDecidiu);
    await repositorios.documentos.salvarSubmissao(submissao);
    await registrarEventos(
      repositorios,
      pedidoDevolvido(documento, { revisao, submissao, conteudoProprio: conteudoProprio(pedido) }, por),
    );
  });

interface LoteDePedidos {
  readonly projetoId: string;
  /** Por `id`. */
  readonly submissoes: readonly string[];
}

export const aprovarEmLote = (
  contexto: Contexto,
  { projetoId, submissoes }: LoteDePedidos,
  relatar: RelatarFalha,
): Promise<ResultadoDoItem[]> =>
  decidirEmLote(contexto, {
    projetoId,
    exigir: exigirDecidir,
    itens: submissoes,
    idDe: (submissaoId) => submissaoId,
    decidir: (submissaoId) => aprovarPedido(contexto, { projetoId, submissaoId }),
    relatar,
  });

/** Um motivo para todos. */
export const devolverEmLote = (
  contexto: Contexto,
  { projetoId, submissoes, motivo }: LoteDePedidos & { readonly motivo: string },
  relatar: RelatarFalha,
): Promise<ResultadoDoItem[]> =>
  decidirEmLote(contexto, {
    projetoId,
    exigir: exigirDecidir,
    conferir: () => lerMotivoDaDevolucao(motivo),
    itens: submissoes,
    idDe: (submissaoId) => submissaoId,
    decidir: (submissaoId) => devolverPedido(contexto, { projetoId, submissaoId, motivo }),
    relatar,
  });
