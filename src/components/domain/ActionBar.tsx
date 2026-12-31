"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { EstadoDaAcao } from "@/core/domain/policies";

const VARIANTES = { PRINCIPAL: "default", DESTRUTIVA: "destructive", COMUM: "outline" } as const;

export interface AcaoDaBarra {
  readonly rotulo: string;
  readonly estado: EstadoDaAcao;
  readonly aoAcionar: () => void;
  readonly tipo?: keyof typeof VARIANTES;
}

/** Recebe o foco: o botão que a causou pode ter saído da tela. */
export function Falha({ mensagem }: { mensagem: string }) {
  const aviso = useRef<HTMLParagraphElement>(null);
  useEffect(() => aviso.current?.focus(), [mensagem]);
  return (
    <p
      ref={aviso}
      role="alert"
      tabIndex={-1}
      className="rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg outline-none wrap-anywhere"
    >
      {mensagem}
    </p>
  );
}

/** Ação não permitida não aparece; bloqueada, aparece desabilitada, com o motivo. */
export function ActionBar({
  acoes,
  ocupada = false,
  falha,
}: {
  acoes: readonly AcaoDaBarra[];
  /** Uma ação sem formulário espera a resposta: nenhuma outra pode começar. */
  ocupada?: boolean;
  /** O que houve com ela. Continua à vista mesmo se as ações deixarem de existir. */
  falha?: string | null;
}) {
  const id = useId();
  const permitidas = acoes.filter(({ estado }) => estado.permitida);
  const motivos = [...new Set(permitidas.flatMap(({ estado }) => estado.motivoDoBloqueio ?? []))];
  if (permitidas.length === 0 && !falha) return null;

  return (
    <div className="grid gap-2">
      {falha && <Falha mensagem={falha} />}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {permitidas.map(({ rotulo, estado, aoAcionar, tipo = "COMUM" }) => (
          <Button
            key={rotulo}
            variant={VARIANTES[tipo]}
            disabled={ocupada || estado.motivoDoBloqueio !== null}
            focusableWhenDisabled
            aria-describedby={
              estado.motivoDoBloqueio === null ? undefined : `${id}-${motivos.indexOf(estado.motivoDoBloqueio)}`
            }
            onClick={aoAcionar}
            className="h-11 data-disabled:opacity-50 md:h-10"
          >
            {rotulo}
          </Button>
        ))}
      </div>
      {motivos.map((motivo, indice) => (
        <p key={motivo} id={`${id}-${indice}`} className="text-xs text-muted-foreground">
          {motivo}
        </p>
      ))}
    </div>
  );
}
