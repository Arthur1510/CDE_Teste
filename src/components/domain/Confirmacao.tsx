"use client";

import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { useFocoEmprestado } from "../hooks/use-foco-emprestado";
import { Formulario } from "./Formulario";

/** No próprio painel, e não em um diálogo: no celular o painel já é um, e eles não se empilham. */
export function Confirmacao<T>({
  titulo,
  children,
  rotulo,
  destrutiva,
  confirmar,
  aoConcluir,
  aoDesistir,
}: {
  titulo: string;
  /** O que acontece depois. */
  children: ReactNode;
  rotulo: string;
  destrutiva?: boolean;
  confirmar: () => Promise<ResultadoDaAction<T>>;
  aoConcluir: (dados: T) => void;
  aoDesistir: () => void;
}) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  return (
    <section aria-labelledby={id} className="grid gap-3 rounded-lg border p-4">
      <h3 id={id} ref={cabecalho} tabIndex={-1} className="font-bold outline-none wrap-anywhere">
        {titulo}
      </h3>
      <p>{children}</p>
      <Formulario rotulo={rotulo} destrutivo={destrutiva} enviar={confirmar} aoConcluir={aoConcluir} />
      <Button variant="outline" onClick={aoDesistir} className="h-11 md:h-10 md:justify-self-start">
        Voltar
      </Button>
    </section>
  );
}
