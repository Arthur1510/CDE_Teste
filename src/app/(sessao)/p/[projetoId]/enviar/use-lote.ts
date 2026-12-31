"use client";

import { useEffect, useReducer, useRef } from "react";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { pedirAprovacao } from "../documentos/actions";
import { confirmarEnvio, conferirLote, iniciarEnvio } from "./actions";
import {
  arquivosAConferir,
  informar,
  LOTE_VAZIO,
  pedidosProntos,
  proximasDaFila,
  reduzir,
  type EventoDoLote,
  type LinhaDoLote,
  type PedidoDeAprovacao,
} from "./lote";
import { calcularHashes, FalhaNoEnvio, transferir } from "./transferencia";

const SEM_RESPOSTA = "Não foi possível falar com o servidor. Confira a sua conexão e tente de novo.";

class Recusa extends FalhaNoEnvio {
  constructor(readonly erro: Extract<ResultadoDaAction<never>, { ok: false }>["erro"]) {
    super(erro.mensagem);
  }
}

async function exigir<T>(resposta: Promise<ResultadoDaAction<T>>): Promise<T> {
  const resultado = await resposta;
  if (resultado.ok) return resultado.dados;
  throw new Recusa(resultado.erro);
}

const mensagemDe = (erro: unknown) => (erro instanceof FalhaNoEnvio ? erro.message : SEM_RESPOSTA);

/** Sem resposta, ou com a sessão vencida, o servidor não chegou a julgar o envio: a confirmação pode ser repetida. */
const podeRepetirAConfirmacao = (erro: unknown) =>
  !(erro instanceof Recusa) || erro.erro.codigo === "NAO_AUTENTICADO";

async function enviar(
  linha: LinhaDoLote,
  { projetoId, pastaId, arquivo, sinal, avisar }: {
    projetoId: string;
    pastaId: string | undefined;
    arquivo: File;
    sinal: AbortSignal;
    avisar: (evento: EventoDoLote) => void;
  },
): Promise<void> {
  const { id, tentativa, etapa } = linha;
  const desta = { id, tentativa };
  try {
    let envioId = etapa.nome === "CONFIRMANDO" ? etapa.envioId : null;
    if (envioId === null) {
      const hashes = await calcularHashes(arquivo, sinal);
      const dados = { ...informar(linha), ...hashes };
      const iniciado = await exigir(iniciarEnvio({ projetoId, pastaId, arquivo: dados }));
      // Quem foi removido durante a espera não pode ser transferido nem confirmado.
      sinal.throwIfAborted();
      envioId = iniciado.envioId;
      avisar({ tipo: "AUTORIZADA", ...desta, envioId });
      await transferir(iniciado, arquivo, {
        sinal,
        aoProgredir: (percentual) => avisar({ tipo: "PROGREDIU", ...desta, percentual }),
      });
      sinal.throwIfAborted();
      avisar({ tipo: "TRANSFERIDA", ...desta });
    }
    avisar({ tipo: "CONFIRMADA", ...desta, confirmado: await exigir(confirmarEnvio({ envioId })) });
  } catch (erro) {
    if (sinal.aborted) return;
    const mensagem = mensagemDe(erro);
    avisar({ tipo: "FALHOU", ...desta, mensagem, soFaltaConfirmar: podeRepetirAConfirmacao(erro) });
  }
}

const pedir = (projetoId: string, { documentoId, numero, versao, oQueMudou }: PedidoDeAprovacao) =>
  exigir(pedirAprovacao({ projetoId, documentoId, numero, versao, oQueMudou: oQueMudou || undefined }));

const emCurso = ({ etapa: { nome } }: LinhaDoLote) =>
  nome === "CALCULANDO_HASH" || nome === "ENVIANDO" || nome === "CONFIRMANDO";

/**
 * Executa o que o estado do lote pede: conferências, uma por vez, envios, até três, e os pedidos de aprovação. As actions de uma aba correm uma
 * por vez, e com poucas pendentes uma correção não espera pelo lote inteiro.
 */
export function useLote(projetoId: string, pastaId?: string) {
  const [lote, despachar] = useReducer(reduzir, LOTE_VAZIO);
  const arquivos = useRef(new Map<number, File>());
  const ultimoId = useRef(0);
  const ultimoPedido = useRef<number | null>(null);
  const envios = useRef(new Map<number, { tentativa: number; controle: AbortController }>());
  const pedidosFeitos = useRef(new Map<number, number>());

  useEffect(() => {
    const { emConferencia: pedido, linhas } = lote;
    if (pedido === null || pedido === ultimoPedido.current) return;
    ultimoPedido.current = pedido;
    void exigir(conferirLote({ projetoId, arquivos: arquivosAConferir(lote) })).then(
      (conferidas) =>
        despachar({
          tipo: "CONFERIDAS",
          pedido,
          linhas: linhas.map(({ id }, indice) => ({ id, conferida: conferidas[indice] })),
        }),
      (erro: unknown) => despachar({ tipo: "CONFERENCIA_FALHOU", pedido, mensagem: mensagemDe(erro) }),
    );
  }, [lote, projetoId]);

  useEffect(() => {
    const ativas = lote.linhas.filter(emCurso);
    for (const [id, { controle }] of envios.current) {
      if (ativas.some((linha) => linha.id === id)) continue;
      controle.abort();
      envios.current.delete(id);
    }
    for (const linha of ativas) {
      if (envios.current.get(linha.id)?.tentativa === linha.tentativa) continue;
      const controle = new AbortController();
      envios.current.set(linha.id, { tentativa: linha.tentativa, controle });
      const arquivo = arquivos.current.get(linha.id)!;
      void enviar(linha, { projetoId, pastaId, arquivo, sinal: controle.signal, avisar: despachar });
    }
    for (const id of proximasDaFila(lote)) despachar({ tipo: "INICIADA", id });
  }, [lote, projetoId, pastaId]);

  useEffect(() => {
    for (const pedido of lote.pedidosDeAprovacao) {
      const { id, tentativa, etapa } = pedido;
      if (etapa.nome !== "PEDINDO" || pedidosFeitos.current.get(id) === tentativa) continue;
      pedidosFeitos.current.set(id, tentativa);
      void pedir(projetoId, pedido).then(
        () => despachar({ tipo: "PEDIDO_FEITO", id, tentativa }),
        (erro: unknown) => despachar({ tipo: "PEDIDO_FALHOU", id, tentativa, mensagem: mensagemDe(erro) }),
      );
    }
    for (const id of pedidosProntos(lote)) despachar({ tipo: "PEDIDO_INICIADO", id });
  }, [lote, projetoId]);

  useEffect(() => {
    const abertos = envios.current;
    return () => {
      for (const { controle } of abertos.values()) controle.abort();
      abertos.clear();
    };
  }, []);

  function acrescentar(novos: readonly File[]) {
    const comId = novos.map((arquivo) => ({ id: (ultimoId.current += 1), arquivo }));
    for (const { id, arquivo } of comId) arquivos.current.set(id, arquivo);
    despachar({
      tipo: "ACRESCENTADOS",
      arquivos: comId.map(({ id, arquivo: { name, size } }) => ({ id, nome: name, tamanho: size })),
    });
  }

  return { lote, despachar, acrescentar };
}
