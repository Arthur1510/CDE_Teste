"use client";

import { cn } from "cn";
import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Sem `texto`, só a etiqueta, ao lado do título. Com ele, o aviso inteiro, que fica acima do botão de baixar. */
export const RessalvaAviso = ({ texto, className }: { texto?: string; className?: string }) => {
  const etiqueta = (
    <span className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-status-wip-fg">
      <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
      Com ressalvas
    </span>
  );
  if (texto === undefined) return etiqueta;
  return (
    <div className={cn("grid gap-1 rounded-lg bg-status-wip-bg px-3 py-2 text-status-wip-fg", className)}>
      {etiqueta}
      <p className="wrap-anywhere whitespace-pre-line">
        <bdi>{texto}</bdi>
      </p>
    </div>
  );
};

/** Faixa compacta no topo do cabeçalho da página do documento, estritamente acima do botão de baixar. */
export function FaixaDeRessalvas({ texto, className }: { texto: string; className?: string }) {
  const paragrafo = useRef<HTMLParagraphElement>(null);
  const [expandida, setExpandida] = useState(false);
  const [cortada, setCortada] = useState(false);

  useEffect(() => {
    const elemento = paragrafo.current;
    if (!elemento || expandida) return;
    const medir = () => setCortada(elemento.scrollHeight > elemento.clientHeight + 1);
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [texto, expandida]);

  return (
    <div
      className={cn(
        "flex items-start gap-2 border-b border-status-wip-fg/15 bg-status-wip-bg px-4 py-2 text-xs text-status-wip-fg",
        className,
      )}
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p
        ref={paragrafo}
        className={cn("min-w-0 flex-1 wrap-anywhere whitespace-pre-line", !expandida && "line-clamp-2")}
      >
        <span className="font-semibold">Com ressalvas: </span>
        <bdi>{texto}</bdi>
      </p>
      {(cortada || expandida) && (
        <button
          type="button"
          onClick={() => setExpandida((anterior) => !anterior)}
          className="-my-0.5 shrink-0 rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:-my-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2"
        >
          {expandida ? "Mostrar menos" : "Ver tudo"}
        </button>
      )}
    </div>
  );
}
