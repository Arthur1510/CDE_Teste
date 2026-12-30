"use server";

import { z } from "zod";
import * as entrega from "@/core/use-cases/emitir-download";
import * as lugar from "@/core/use-cases/mover-documento";
import * as subpastas from "@/core/use-cases/organizar-subpastas";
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
