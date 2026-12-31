"use server";

import { z } from "zod";
import * as formatos from "@/core/use-cases/definir-formatos";
import { actionAutenticada } from "../../../../../_servidor/criar-action";

// Folgados: só barram o que nenhuma tela enviaria.
const lista = z.array(z.string().max(100)).max(100).readonly();

export const definirFormatos = actionAutenticada(
  z.object({ projetoId: z.string().max(100), formatos: lista, origem: lista }),
  async (dados, sessao) => {
    await formatos.definirFormatos(sessao, dados);
  },
);
