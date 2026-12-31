"use server";

import { z } from "zod";
import * as entrega from "@/core/use-cases/emitir-download";
import { actionAutenticada } from "../../../../_servidor/criar-action";

const id = z.string().max(100);
const arquivo = z.object({ projetoId: id, arquivoId: id });

// As duas registram o acesso: chame-as de um clique ou do visualizador já na tela, nunca ao renderizar uma página.
export const baixarArquivo = actionAutenticada(arquivo, (dados, sessao) => entrega.emitirDownload(sessao, dados));

export const abrirPrancha = actionAutenticada(arquivo, (dados, sessao) => entrega.abrirPrancha(sessao, dados));
