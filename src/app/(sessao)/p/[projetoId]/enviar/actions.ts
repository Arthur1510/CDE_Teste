"use server";

import { z } from "zod";
import { LIMITE_DO_LOTE } from "@/core/domain/envio";
import * as conferencia from "@/core/use-cases/conferir-lote";
import * as confirmacao from "@/core/use-cases/confirmar-envio";
import * as inicio from "@/core/use-cases/iniciar-envio";
import { actionAutenticada } from "../../../../_servidor/criar-action";

// Folgados: só barram o que nenhuma tela enviaria. O que a pessoa pode ter escrito volta com o motivo, dado pelo domínio.
const id = z.string().max(100);
const texto = z.string().max(1_000);
const CAMPOS_POR_ARQUIVO = 30;

const arquivo = z.object({
  nome: texto,
  tamanho: z.number(),
  correcoes: z
    .record(z.string().max(200), texto.optional())
    .refine((correcoes) => Object.keys(correcoes).length <= CAMPOS_POR_ARQUIVO)
    .optional(),
  titulo: texto.optional(),
  oQueMudou: texto.optional(),
});

/** Só lê: nada é gravado antes de `iniciarEnvio`. */
export const conferirLote = actionAutenticada(
  z.object({ projetoId: id, arquivos: z.array(arquivo).max(LIMITE_DO_LOTE).readonly() }),
  (dados, sessao) => conferencia.conferirLote(sessao, dados),
);

export const iniciarEnvio = actionAutenticada(
  z.object({
    projetoId: id,
    arquivo: arquivo.extend({ sha256: z.string().max(64), md5: z.string().max(32) }),
    pastaId: id.optional(),
  }),
  (dados, sessao) => inicio.iniciarEnvio(sessao, dados),
);

export const confirmarEnvio = actionAutenticada(z.object({ envioId: id }), (dados, sessao) =>
  confirmacao.confirmarEnvio(sessao, dados),
);
