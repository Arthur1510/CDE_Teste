"use server";

import { z } from "zod";
import * as acesso from "@/core/use-cases/acesso-a-pasta";
import * as entrega from "@/core/use-cases/emitir-download";
import * as lugar from "@/core/use-cases/mover-documento";
import * as subpastas from "@/core/use-cases/organizar-subpastas";
import * as pedidos from "@/core/use-cases/pedir-aprovacao";
import * as revisoes from "@/core/use-cases/retomar-revisao";
import { actionAutenticada } from "../../../../_servidor/criar-action";

const id = z.string().max(100);
const arquivo = z.object({ projetoId: id, arquivoId: id });

// As duas registram o acesso: chame-as de um clique ou do visualizador já na tela, nunca ao renderizar uma página.
export const baixarArquivo = actionAutenticada(arquivo, (dados, sessao) => entrega.emitirDownload(sessao, dados));

export const abrirPrancha = actionAutenticada(arquivo, (dados, sessao) => entrega.abrirPrancha(sessao, dados));

// Folgado, como o de enviar: o que a pessoa pode ter escrito volta com o motivo, dado pelo domínio.
const nome = z.string().max(1_000);
const subpasta = z.object({ projetoId: id, pastaId: id });
/** Nulo é direto na fase. Obrigatório, para que um destino esquecido não solte nada nela. */
const destino = { destinoId: id.nullable() };

export const criarSubpasta = actionAutenticada(
  z.object({ projetoId: id, disciplinaId: id, fase: id, maeId: id.nullable(), nome }),
  (dados, sessao) => subpastas.criarSubpasta(sessao, dados),
);

export const renomearSubpasta = actionAutenticada(subpasta.extend({ nome }), (dados, sessao) =>
  subpastas.renomearSubpasta(sessao, dados),
);

export const moverSubpasta = actionAutenticada(subpasta.extend(destino), (dados, sessao) =>
  subpastas.moverSubpasta(sessao, dados),
);

export const excluirSubpasta = actionAutenticada(subpasta, (dados, sessao) => subpastas.excluirSubpasta(sessao, dados));

export const moverDocumento = actionAutenticada(
  z.object({ projetoId: id, documentoId: id, ...destino }),
  (dados, sessao) => lugar.moverDocumento(sessao, dados),
);

export const retomarRevisao = actionAutenticada(
  z.object({ projetoId: id, documentoId: id, revisaoId: id, motivo: z.string().max(1_000).optional() }),
  (dados, sessao) => revisoes.retomarRevisao(sessao, dados),
);

const destinoDeApontamento = z.discriminatedUnion("destino", [
  z.object({
    apontamentoId: id,
    destino: z.literal("RESOLVER"),
  }),
  z.object({
    apontamentoId: id,
    destino: z.literal("LIBERAR_VISIBILIDADE"),
    novaVisibilidade: z.enum(["EQUIPES_SELECIONADAS", "TODAS_EQUIPES"]),
    novasEquipesIds: z.array(id).max(200),
    novoResponsavelId: id.nullable(),
  }),
]);

/** `versao`: a que a pessoa tinha à vista. */
export const pedirAprovacao = actionAutenticada(
  z.object({
    projetoId: id,
    documentoId: id,
    numero: z.number().int().min(0),
    versao: z.number().int().min(1),
    oQueMudou: z.string().max(5_000).optional(),
    destinos: z.array(destinoDeApontamento).max(200).optional(),
  }),
  (dados, sessao) => pedidos.pedirAprovacao(sessao, dados),
);

export const cancelarPedido = actionAutenticada(z.object({ projetoId: id, submissaoId: id }), (dados, sessao) =>
  pedidos.cancelarPedido(sessao, dados),
);

export const liberarAcesso = actionAutenticada(
  z.object({
    projetoId: id,
    disciplinaId: id,
    // Obrigatórios, como o destino: esquecidos, abririam a disciplina inteira ou nunca venceriam.
    fase: id.nullable(),
    pastaId: id.nullable(),
    ultimoDia: id.nullable(),
    para: z.object({ tipo: z.enum(["EQUIPE", "MEMBRO"]), id }),
    estados: z.array(id).max(10),
  }),
  (dados, sessao) => acesso.liberarAcesso(sessao, dados),
);

export const removerAcesso = actionAutenticada(z.object({ projetoId: id, liberacaoId: id }), (dados, sessao) =>
  acesso.removerAcesso(sessao, dados),
);
