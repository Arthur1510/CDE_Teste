import { cn } from "cn";
import { Archive, CircleCheck, PencilRuler, Users, type LucideIcon } from "lucide-react";
import type { EstadoDaRevisao } from "@/core/domain/documento";

const ESTADOS: Readonly<Record<EstadoDaRevisao, { nome: string; Icone: LucideIcon; fundo: string; texto: string }>> = {
  WIP: { nome: "WIP", Icone: PencilRuler, fundo: "bg-status-wip-bg", texto: "text-status-wip-fg" },
  COMPARTILHADO: {
    nome: "Compartilhado",
    Icone: Users,
    fundo: "bg-status-compartilhado-bg",
    texto: "text-status-compartilhado-fg",
  },
  PUBLICADO: { nome: "Publicado", Icone: CircleCheck, fundo: "bg-status-publicado-bg", texto: "text-status-publicado-fg" },
  ARQUIVADO: { nome: "Arquivado", Icone: Archive, fundo: "bg-status-arquivado-bg", texto: "text-status-arquivado-fg" },
};

export const nomeDoEstado = (estado: EstadoDaRevisao): string => ESTADOS[estado].nome;

export function IconeDoEstado({ estado, className }: { estado: EstadoDaRevisao; className?: string }) {
  const { Icone, texto } = ESTADOS[estado];
  return <Icone aria-hidden className={cn("size-4 shrink-0", texto, className)} />;
}

export function RevisionStatusBadge({
  estado,
  rxx,
}: {
  estado: EstadoDaRevisao;
  /** Como `R02`, quando o selo fala de outra revisão que não a da linha. */
  rxx?: string;
}) {
  const { nome, Icone, fundo, texto } = ESTADOS[estado];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold whitespace-nowrap in-[:is(tr,li)[aria-current=true]]:ring-1 in-[:is(tr,li)[aria-current=true]]:ring-current",
        fundo,
        texto,
      )}
    >
      <Icone aria-hidden className="size-3.5 shrink-0" />
      {rxx && <span className="font-mono">{`${rxx} `}</span>}
      {rxx && estado === "WIP" ? "em WIP" : nome}
    </span>
  );
}
