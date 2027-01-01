import { cn } from "cn";
import { Archive, CircleCheck, CircleDot, Clock, Lock, Users, type LucideIcon } from "lucide-react";
import type {
  StatusDoApontamento,
  TipoDeApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";

const STATUS_ESTILOS: Readonly<
  Record<StatusDoApontamento, { readonly nome: string; readonly Icone: LucideIcon; readonly contorno: string }>
> = {
  ABERTO: {
    nome: "Aberto",
    Icone: CircleDot,
    contorno: "border-status-wip-fg text-status-wip-fg",
  },
  EM_ANDAMENTO: {
    nome: "Em andamento",
    Icone: Clock,
    contorno: "border-status-compartilhado-fg text-status-compartilhado-fg",
  },
  RESOLVIDO: {
    nome: "Resolvido",
    Icone: CircleCheck,
    contorno: "border-status-publicado-fg text-status-publicado-fg",
  },
  ENCERRADO: {
    nome: "Encerrado",
    Icone: Archive,
    contorno: "border-status-arquivado-fg text-status-arquivado-fg",
  },
};

export function nomeDoStatusDoApontamento(status: StatusDoApontamento, tipo: TipoDeApontamento = "PROJETO"): string {
  if (tipo === "RFI" && status === "RESOLVIDO") return "Respondido";
  return STATUS_ESTILOS[status].nome;
}

/**
 * Status de apontamento: só com contorno (sem fundo preenchido), para não se confundir com o estado da revisão.
 * Em RFI, `RESOLVIDO` aparece como "Respondido" (docs/design-system.md, seção 2).
 */
export function ApontamentoStatusBadge({
  status,
  tipo = "PROJETO",
  className,
}: {
  readonly status: StatusDoApontamento;
  readonly tipo?: TipoDeApontamento;
  readonly className?: string;
}) {
  const { Icone, contorno } = STATUS_ESTILOS[status];
  const nome = nomeDoStatusDoApontamento(status, tipo);
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-sm border bg-card px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        contorno,
        className,
      )}
    >
      <Icone aria-hidden className="size-3.5 shrink-0" />
      {nome}
    </span>
  );
}

/** Etiqueta "Interno" com o par do WIP (docs/design-system.md, seção 2). */
export function EtiquetaInterno({ className }: { readonly className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-sm bg-status-wip-bg px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-status-wip-fg",
        className,
      )}
    >
      <Lock aria-hidden className="size-3 shrink-0" />
      Interno
    </span>
  );
}

export function SeloDeVisibilidade({
  visibilidade,
  quantidadeDeEquipes = 0,
  className,
}: {
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly quantidadeDeEquipes?: number;
  readonly className?: string;
}) {
  if (visibilidade === "INTERNO") return <EtiquetaInterno className={className} />;
  const texto =
    visibilidade === "TODAS_EQUIPES"
      ? "Todas as equipes"
      : quantidadeDeEquipes === 1
        ? "+1 equipe"
        : `+${quantidadeDeEquipes} equipes`;
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-sm border border-border bg-surface px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      <Users aria-hidden className="size-3 shrink-0" />
      {texto}
    </span>
  );
}
