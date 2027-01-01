"use server";

import { z } from "zod";
import * as leitura from "@/core/use-cases/marcar-avisos-lidos";
import { actionAutenticada } from "../../../../_servidor/criar-action";

const id = z.string().max(100);

export const marcarAvisoLido = actionAutenticada(z.object({ projetoId: id, grupo: id, ultimoId: id }), (dados, sessao) =>
  leitura.marcarAvisoLido(sessao, dados),
);

export const marcarTodosOsAvisosLidos = actionAutenticada(z.object({ projetoId: id, ultimoId: id }), (dados, sessao) =>
  leitura.marcarTodosOsAvisosLidos(sessao, dados),
);
