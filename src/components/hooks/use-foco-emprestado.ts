import { useEffect, useRef } from "react";

/**
 * Para quando quem abriu já não existe, como o botão de um item excluído. Marcam-se títulos, e vale o último: o do
 * trecho mais próximo do que sumiu.
 */
export const focoDeReserva = (): HTMLElement | null =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-foco-reserva]")).at(-1) ?? null;

export const podeReceberDeVolta = (anterior: Element | null): anterior is HTMLElement =>
  anterior instanceof HTMLElement && anterior !== document.body && anterior.isConnected;

/**
 * Leva o foco ao que acabou de abrir e, ao fechar, o devolve a quem o abriu. `ativo` falso: o que abriu só acompanha o que
 * a pessoa faz em outro lugar, e o foco continua lá.
 */
export function useFocoEmprestado<T extends HTMLElement>(ativo = true) {
  const alvo = useRef<T>(null);
  useEffect(() => {
    if (!ativo) return;
    const anterior = document.activeElement;
    alvo.current?.focus();
    return () => {
      // Se a pessoa já foi para outro controle, o foco é dele.
      if (document.activeElement !== document.body) return;
      (podeReceberDeVolta(anterior) ? anterior : focoDeReserva())?.focus();
    };
  }, [ativo]);
  return alvo;
}
