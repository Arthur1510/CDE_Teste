"use client";

import { useEffect } from "react";

let avisoAtual: string | null = null;

/** Para o que sai da tela sem ser um link, como encerrar a sessão. Verdadeiro se nada seria perdido ou se a pessoa aceitou. */
export const confirmarSaida = (): boolean => avisoAtual === null || window.confirm(avisoAtual);

/** O TypeScript ainda não descreve a Navigation API. */
interface EventoDeNavegacao extends Event {
  readonly navigationType: "push" | "replace" | "reload" | "traverse";
}

const linkDoClique = ({ target }: MouseEvent) =>
  target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;

const abreEmOutroLugar = (clique: MouseEvent, { target }: HTMLAnchorElement) =>
  clique.button !== 0 ||
  clique.ctrlKey ||
  clique.metaKey ||
  clique.shiftKey ||
  clique.altKey ||
  (target !== "" && target !== "_self");

/**
 * Se a pessoa sair da tela a partir de agora, mesmo que a outra ainda esteja a caminho e esta continue montada.
 * `origem`: o link que ela acionou, no qual clicar de novo não é sair.
 */
export function observarSaida(origem: HTMLElement) {
  const endereco = location.href;
  const controle = new AbortController();
  const { signal } = controle;
  const sair = () => controle.abort();
  window.addEventListener(
    "click",
    (clique) => {
      const link = linkDoClique(clique);
      if (link && link !== origem && !abreEmOutroLugar(clique, link)) sair();
    },
    { signal, capture: true },
  );
  // A busca, que vai a Documentos.
  window.addEventListener("submit", sair, { signal, capture: true });
  return { saiu: () => signal.aborted || location.href !== endereco, parar: sair };
}

/**
 * Enquanto houver `aviso`, sair da tela pede confirmação: fechar ou recarregar a aba, seguir um link e voltar no
 * histórico. O navegador escolhe o texto do primeiro caso; nos outros, aparece `aviso`.
 */
export function useAvisoAoSair(aviso: string | null) {
  useEffect(() => {
    if (aviso === null) return;
    avisoAtual = aviso;
    const controle = new AbortController();
    const { signal } = controle;

    window.addEventListener("beforeunload", (evento) => evento.preventDefault(), { signal });
    // Na captura, antes do `Link` do Next.js, que não navega se o clique já foi cancelado.
    window.addEventListener(
      "click",
      (clique) => {
        const link = linkDoClique(clique);
        if (link && !abreEmOutroLugar(clique, link) && !confirmarSaida()) clique.preventDefault();
      },
      { signal, capture: true },
    );
    // O Next.js não deixa impedir a volta no histórico. Sem esta API, só os outros casos são confirmados.
    const { navigation } = window as Window & { navigation?: EventTarget };
    navigation?.addEventListener(
      "navigate",
      (evento) => {
        const { navigationType, cancelable } = evento as EventoDeNavegacao;
        if (navigationType === "traverse" && cancelable && !confirmarSaida()) evento.preventDefault();
      },
      { signal },
    );
    return () => {
      avisoAtual = null;
      controle.abort();
    };
  }, [aviso]);
}
