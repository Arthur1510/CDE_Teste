"use server";

import { z } from "zod";
import {
  PRIORIDADES_DO_APONTAMENTO,
  VISIBILIDADES_DO_APONTAMENTO,
} from "@/core/domain/apontamento";
import { ORDENS_DE_APONTAMENTOS } from "@/core/ports/apontamento-repository";
import * as abertura from "@/core/use-cases/abrir-apontamento";
import * as statusUc from "@/core/use-cases/alterar-status-apontamento";
import * as visibilidadeUc from "@/core/use-cases/alterar-visibilidade-apontamento";
import * as atualizacao from "@/core/use-cases/atualizar-apontamento";
import * as comentarioUc from "@/core/use-cases/comentar-apontamento";
import * as criacao from "@/core/use-cases/criar-apontamento";
import * as imagensUc from "@/core/use-cases/enviar-imagem-apontamento";
import * as listagem from "@/core/use-cases/listar-apontamentos";
import * as preparo from "@/core/use-cases/preparar-novo-apontamento";
import * as remocaoImagem from "@/core/use-cases/remover-imagem-apontamento";
import * as vinculoPrancha from "@/core/use-cases/vincular-prancha-apontamento";
import { actionAutenticada } from "../../../../_servidor/criar-action";
import { montarDetalheDeApontamento, montarOpcoesDeApontamento } from "./tela";

// Limites folgados no Zod para que o domínio devolva mensagens precisas de campo.
const id = z.string().max(100);
const textoCurto = z.string().max(1_000);
const textoLongo = z.string().max(5_000);
const listaDeIds = z.array(id).max(200);
const prioridade = z.enum(PRIORIDADES_DO_APONTAMENTO);
const visibilidade = z.enum(VISIBILIDADES_DO_APONTAMENTO);

const posicaoSchema = z.object({
  tipo: z.literal("PRANCHA"),
  arquivoId: id,
  pagina: z.number().int(),
  x: z.number(),
  y: z.number(),
});

export const criarApontamentoAction = actionAutenticada(
  z.object({
    projetoId: id,
    disciplinaId: id.optional(),
    documentoId: id.nullable().optional(),
    revisaoId: id.nullable().optional(),
    titulo: textoCurto,
    descricao: textoLongo.nullable().optional(),
    pavimento: textoCurto,
    local: textoCurto.nullable().optional(),
    prioridade: prioridade.optional(),
    responsavelId: id,
    prazo: z.string().max(30),
    visibilidade: visibilidade.optional(),
    equipesVisiveisIds: listaDeIds.optional(),
    posicao: posicaoSchema.nullable().optional(),
    documentoRelacionadoId: id.nullable().optional(),
  }),
  (dados, sessao) => criacao.criarApontamento(sessao, dados),
);

export const atualizarApontamentoAction = actionAutenticada(
  z.object({
    projetoId: id,
    apontamentoId: id,
    titulo: textoCurto.optional(),
    descricao: textoLongo.nullable().optional(),
    pavimento: textoCurto.optional(),
    local: textoCurto.nullable().optional(),
    prioridade: prioridade.optional(),
    prazo: z.string().max(30).optional(),
    responsavelId: id.optional(),
    posicao: posicaoSchema.nullable().optional(),
    documentoRelacionadoId: id.nullable().optional(),
  }),
  (dados, sessao) => atualizacao.atualizarApontamento(sessao, dados),
);

export const vincularPranchaApontamentoAction = actionAutenticada(
  z.object({
    projetoId: id,
    apontamentoId: id,
    documentoId: id,
    revisaoId: id,
    posicao: posicaoSchema.nullable().optional(),
  }),
  (dados, sessao) => vinculoPrancha.vincularPranchaApontamento(sessao, dados),
);

export const alterarVisibilidadeApontamentoAction = actionAutenticada(
  z.object({
    projetoId: id,
    apontamentoId: id,
    visibilidade,
    equipesVisiveisIds: listaDeIds.optional(),
    novoResponsavelId: id.optional(),
  }),
  (dados, sessao) => visibilidadeUc.alterarVisibilidadeApontamento(sessao, dados),
);

const acaoDeStatus = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("INICIAR") }),
  z.object({ acao: z.literal("RESOLVER"), resolvidoNaRevisaoId: id.nullable().optional() }),
  z.object({ acao: z.literal("ENCERRAR") }),
  z.object({ acao: z.literal("REABRIR") }),
]);

export const alterarStatusApontamentoAction = actionAutenticada(
  z.object({ projetoId: id, apontamentoId: id }).and(acaoDeStatus),
  (dados, sessao) => statusUc.alterarStatusApontamento(sessao, dados),
);

export const reabrirApontamentoAction = actionAutenticada(
  z.object({ projetoId: id, apontamentoId: id }),
  (dados, sessao) => statusUc.reabrirApontamento(sessao, dados),
);

export const comentarApontamentoAction = actionAutenticada(
  z.object({ projetoId: id, apontamentoId: id, texto: textoLongo }),
  (dados, sessao) => comentarioUc.comentarApontamento(sessao, dados),
);

export const iniciarEnvioImagemAction = actionAutenticada(
  z.object({
    projetoId: id,
    apontamentoId: id,
    nomeOriginal: textoCurto,
    mime: z.string().max(100).optional(),
    tamanho: z.number().int().min(0),
    sha256: z.string().max(100),
    md5: z.string().max(100),
  }),
  (dados, sessao) => imagensUc.iniciarEnvioImagem(sessao, dados),
);

export const confirmarEnvioImagemAction = actionAutenticada(
  z.object({ envioId: id }),
  (dados, sessao) => imagensUc.confirmarEnvioImagem(sessao, dados),
);

export const removerImagemApontamentoAction = actionAutenticada(
  z.object({ projetoId: id, apontamentoId: id, imagemId: id }),
  (dados, sessao) => remocaoImagem.removerImagemApontamento(sessao, dados),
);

export const abrirApontamentoAction = actionAutenticada(
  z.object({ projetoId: id, apontamentoId: id }),
  async (dados, sessao) => montarDetalheDeApontamento(dados.projetoId, await abertura.abrirApontamento(sessao, dados)),
);

export const prepararNovoApontamentoAction = actionAutenticada(
  z.object({ projetoId: id }),
  async (dados, sessao) => montarOpcoesDeApontamento(await preparo.prepararNovoApontamento(sessao, dados)),
);

const filtroDeStatus = z.enum([
  "EM_ABERTO",
  "VENCIDOS",
  "TODOS",
  "ABERTO",
  "EM_ANDAMENTO",
  "RESOLVIDO",
  "ENCERRADO",
]);

const filtroDeVinculo = z.enum(["TODOS", "COM_PRANCHA", "AVULSO"]);

export const listarApontamentosAction = actionAutenticada(
  z.object({
    projetoId: id,
    filtros: z
      .object({
        status: filtroDeStatus.optional(),
        disciplinaId: id.optional(),
        prioridade: prioridade.optional(),
        responsavelId: id.optional(),
        visibilidade: visibilidade.optional(),
        vinculo: filtroDeVinculo.optional(),
        documentoId: id.optional(),
        busca: textoCurto.optional(),
      })
      .optional(),
    ordem: z.enum(ORDENS_DE_APONTAMENTOS).optional(),
    sentido: z.enum(["CRESCENTE", "DECRESCENTE"]).optional(),
    pagina: z.number().int().min(1).max(999_999).optional(),
    porPagina: z.number().int().min(1).max(100).optional(),
  }),
  (dados, sessao) => listagem.listarApontamentos(sessao, dados),
);
