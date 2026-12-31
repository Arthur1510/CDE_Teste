"use server";

import { z } from "zod";
import * as decisoes from "@/core/use-cases/decidir-pedido";
import * as publicacao from "@/core/use-cases/publicar-revisao";
import { actionAutenticada } from "../../../../_servidor/criar-action";

// Folgados, como nas outras telas: o motivo de recusar um texto longo ou um lote grande é dado pelo domínio.
const id = z.string().max(100);
const texto = z.string().max(5_000);
const lote = <T extends z.ZodType>(item: T) => z.array(item).max(200);

const pedido = z.object({ projetoId: id, submissaoId: id });
const revisao = z.object({ documentoId: id, revisaoId: id });
const pedidos = z.object({ projetoId: id, submissoes: lote(id) });

/** A resposta do lote só diz que o item falhou: a causa fica no registro do servidor. */
const relatar = (falha: unknown) => console.error("Falha em um item do lote:", falha);

export const aprovarPedido = actionAutenticada(pedido, (dados, sessao) => decisoes.aprovarPedido(sessao, dados));

export const devolverPedido = actionAutenticada(pedido.extend({ motivo: texto }), (dados, sessao) =>
  decisoes.devolverPedido(sessao, dados),
);

export const publicarRevisao = actionAutenticada(
  // Obrigatórias, ainda que nulas: esquecidas, a revisão seria publicada sem elas, e isso não se desfaz.
  revisao.extend({ projetoId: id, ressalvas: texto.nullable() }),
  (dados, sessao) => publicacao.publicarRevisao(sessao, dados),
);

export const aprovarEmLote = actionAutenticada(pedidos, (dados, sessao) =>
  decisoes.aprovarEmLote(sessao, dados, relatar),
);

export const devolverEmLote = actionAutenticada(pedidos.extend({ motivo: texto }), (dados, sessao) =>
  decisoes.devolverEmLote(sessao, dados, relatar),
);

export const publicarEmLote = actionAutenticada(z.object({ projetoId: id, itens: lote(revisao) }), (dados, sessao) =>
  publicacao.publicarEmLote(sessao, dados, relatar),
);
