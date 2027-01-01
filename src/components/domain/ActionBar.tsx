"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { EstadoDaAcao } from "@/core/domain/policies";

const VARIANTES = { PRINCIPAL: "default", DESTRUTIVA: "destructive", COMUM: "outline" } as const;

export interface AcaoDaBarra {
  readonly rotulo: string;
  readonly estado: EstadoDaAcao;
  readonly aoAcionar: () => void;
  readonly tipo?: keyof typeof VARIANTES;
  /** Verdadeiro quando a ação abre um formulário no painel lateral. */
  readonly abreFormulario?: boolean;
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

const EM_UMA_FRASE = new Intl.ListFormat("pt-BR");

/** Ação não permitida não aparece; bloqueada, aparece desabilitada, com o motivo. */
export function ActionBar({
  acoes,
  ocupada = false,
  falha,
  motivoSobOBotao = false,
  compacto = false,
  depois,
}: {
  acoes: readonly AcaoDaBarra[];
  /** Uma ação sem formulário espera a resposta: nenhuma outra pode começar. */
  ocupada?: boolean;
  /** O que houve com ela. Continua à vista mesmo se as ações deixarem de existir. */
  falha?: string | null;
  /** Onde a barra tem largura: abaixo de todos os botões, o motivo começaria sob um que está ativo. */
  motivoSobOBotao?: boolean;
  /** Altura de 36 px a partir de 768 px, na barra compacta da página do documento. */
  compacto?: boolean;
  /** Controles finais da barra (ex.: overflow e recolher painel), mantidos colados ao último botão mesmo com motivo abaixo. */
  depois?: ReactNode;
}) {
  const id = useId();
  const permitidas = acoes.filter(({ estado }) => estado.permitida);
  const motivos = [...new Set(permitidas.flatMap(({ estado }) => estado.motivoDoBloqueio ?? []))];
  if (permitidas.length === 0 && !falha) return depois ? <>{depois}</> : null;

  const doMotivo = (motivo: string) => permitidas.filter(({ estado }) => estado.motivoDoBloqueio === motivo);
  const desenhar = ({ rotulo, estado, aoAcionar, tipo = "COMUM" }: AcaoDaBarra) => (
    <Button
      key={rotulo}
      variant={VARIANTES[tipo]}
      disabled={ocupada || estado.motivoDoBloqueio !== null}
      focusableWhenDisabled
      aria-describedby={estado.motivoDoBloqueio === null ? undefined : `${id}-${motivos.indexOf(estado.motivoDoBloqueio)}`}
      onClick={aoAcionar}
      className={compacto ? "h-11 data-disabled:opacity-50 md:h-9 md:px-3" : "h-11 data-disabled:opacity-50 md:h-10"}
    >
      {rotulo}
    </Button>
  );
  const explicar = (motivo: string, indice: number, compactoNoGrid = false) => (
    <p key={motivo} className={compactoNoGrid ? "w-0 min-w-full text-xs text-muted-foreground" : "text-xs text-muted-foreground"}>
      {motivos.length > 1 && (
        <span className="font-semibold">{EM_UMA_FRASE.format(doMotivo(motivo).map(({ rotulo }) => rotulo))}: </span>
      )}
      {/* Só o motivo descreve o botão: o nome dele já foi lido. */}
      <span id={`${id}-${indice}`}>{motivo}</span>
    </p>
  );

  const comMotivosNoGrid = motivoSobOBotao && motivos.length > 0;
  return (
    <div className="grid gap-2">
      {falha && <Falha mensagem={falha} />}
      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {(motivoSobOBotao ? permitidas.filter(({ estado }) => estado.motivoDoBloqueio === null) : permitidas).map(desenhar)}
        {comMotivosNoGrid
          ? motivos.map((motivo, indice) => (
              <div key={motivo} className="grid min-w-[min(100%,13rem)] max-w-72 gap-1">
                <div className="flex flex-wrap items-start gap-2">
                  {doMotivo(motivo).map(desenhar)}
                  {indice === motivos.length - 1 && depois}
                </div>
                {explicar(motivo, indice, true)}
              </div>
            ))
          : depois}
      </div>
      {!motivoSobOBotao && motivos.map((motivo, indice) => explicar(motivo, indice))}
    </div>
  );
}
