import { cn } from "cn";
import { TriangleAlert } from "lucide-react";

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
