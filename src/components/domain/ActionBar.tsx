"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { EstadoDaAcao } from "@/core/domain/policies";

const VARIANTES = { PRINCIPAL: "default", DESTRUTIVA: "destructive", COMUM: "outline" } as const;

export interface AcaoDaBarra {
  readonly rotulo: string;
  readonly estado: EstadoDaAcao;
  readonly aoAcionar: () => void;
  readonly tipo?: keyof typeof VARIANTES;
}

/** Ação não permitida não aparece; bloqueada, aparece desabilitada, com o motivo. */
export function ActionBar({ acoes }: { acoes: readonly AcaoDaBarra[] }) {
  const id = useId();
  const permitidas = acoes.filter(({ estado }) => estado.permitida);
  const motivos = [...new Set(permitidas.flatMap(({ estado }) => estado.motivoDoBloqueio ?? []))];
  if (permitidas.length === 0) return null;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {permitidas.map(({ rotulo, estado, aoAcionar, tipo = "COMUM" }) => (
          <Button
            key={rotulo}
            variant={VARIANTES[tipo]}
            disabled={estado.motivoDoBloqueio !== null}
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
