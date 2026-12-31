"use client";

import { useEffect, useReducer, useRef } from "react";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { confirmarEnvio, conferirLote, iniciarEnvio } from "./actions";
import {
  arquivosAConferir,
  LOTE_VAZIO,
  proximasDaFila,
  reduzir,
  type EventoDoLote,
  type LinhaDoLote,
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

type LinhaIniciada = Pick<LinhaDoLote, "id" | "tentativa" | "nome" | "tamanho" | "correcoes" | "titulo" | "etapa">;

async function enviar(
  linha: LinhaIniciada,
  { projetoId, pastaId, arquivo, sinal, avisar }: {
    projetoId: string;
    pastaId: string | undefined;
    arquivo: File;
    sinal: AbortSignal;
    avisar: (evento: EventoDoLote) => void;
  },
): Promise<void> {
  const { id, tentativa, nome, tamanho, correcoes, titulo, etapa } = linha;
  const desta = { id, tentativa };
  try {
    let envioId = etapa.nome === "CONFIRMANDO" ? etapa.envioId : null;
    if (envioId === null) {
      const hashes = await calcularHashes(arquivo, sinal);
      const dados = { nome, tamanho, correcoes, titulo, ...hashes };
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

const emCurso = ({ etapa: { nome } }: LinhaDoLote) =>
  nome === "CALCULANDO_HASH" || nome === "ENVIANDO" || nome === "CONFIRMANDO";

/**
 * Executa o que o estado do lote pede: conferências, uma por vez, e envios, até três. As actions de uma aba correm uma
 * por vez, e com poucas pendentes uma correção não espera pelo lote inteiro.
 */
export function useLote(projetoId: string, pastaId?: string) {
  const [lote, despachar] = useReducer(reduzir, LOTE_VAZIO);
  const arquivos = useRef(new Map<number, File>());
  const ultimoId = useRef(0);
  const ultimoPedido = useRef<number | null>(null);
  const envios = useRef(new Map<number, { tentativa: number; controle: AbortController }>());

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
