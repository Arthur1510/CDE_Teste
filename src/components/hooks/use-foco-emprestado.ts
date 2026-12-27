import { useEffect, useRef } from "react";

/** Leva o foco ao que acabou de abrir e, ao fechar, o devolve a quem o abriu. */
export function useFocoEmprestado<T extends HTMLElement>() {
  const alvo = useRef<T>(null);
  useEffect(() => {
    const anterior = document.activeElement;
    alvo.current?.focus();
    return () => {
      // Se a pessoa já foi para outro controle, o foco é dele.
      if (document.activeElement === document.body && anterior instanceof HTMLElement) anterior.focus();
    };
  }, []);
  return alvo;
}
