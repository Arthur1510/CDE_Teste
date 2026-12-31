"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { useFocoEmprestado } from "../hooks/use-foco-emprestado";
import { Falha } from "./ActionBar";
import { Formulario, type Valores } from "./Formulario";

/** No próprio painel, e não em um diálogo: no celular o painel já é um, e eles não se empilham. */
export function Confirmacao<T>({
  titulo,
  children,
  falha,
  campos,
  rotulo,
  destrutiva,
  confirmar,
  aoConcluir,
  aoDesistir,
}: {
  titulo: string;
  /** O que acontece depois. */
  children: ReactNode;
  /** A de um passo depois do formulário. A dele, ele mesmo mostra. */
  falha?: string | null;
  campos?: ReactNode;
  rotulo: string;
  destrutiva?: boolean;
  confirmar: (valores: Valores) => Promise<ResultadoDaAction<T>>;
  aoConcluir: (dados: T) => void;
  aoDesistir: () => void;
}) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  const caixa = useRef<HTMLElement>(null);
  // O foco só traz o título à vista: no fim de um painel que rola, os botões ficariam escondidos.
  useEffect(() => {
    caixa.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section ref={caixa} aria-labelledby={id} className="grid scroll-my-4 gap-3">
      <h3 id={id} ref={cabecalho} tabIndex={-1} className="font-bold outline-none wrap-anywhere">
        {titulo}
      </h3>
      <p>{children}</p>
      {falha && <Falha mensagem={falha} />}
      <Formulario rotulo={rotulo} destrutivo={destrutiva} enviar={confirmar} aoConcluir={aoConcluir} aoDesistir={aoDesistir}>
        {campos}
      </Formulario>
    </section>
  );
}
