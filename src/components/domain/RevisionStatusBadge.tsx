import { cn } from "cn";
import { Archive, CircleCheck, Clock, PencilRuler, Undo2, Users, type LucideIcon } from "lucide-react";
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
  pendente = false,
}: {
  estado: EstadoDaRevisao;
  /** Com pedido de aprovação sem decisão. Não é outro estado: o selo é o mesmo, com o contorno, e o relógio vem ao lado. */
  pendente?: boolean;
  /** Como `R02`, quando o selo fala de outra revisão que não a da linha. */
  rxx?: string;
}) {
  const { nome, Icone, fundo, texto } = ESTADOS[estado];
  const doOutro = rxx && estado === "WIP";
  const selo = (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        pendente
          ? "align-middle ring-1 ring-primary"
          : "in-[:is(tr,li)[aria-current=true]]:ring-1 in-[:is(tr,li)[aria-current=true]]:ring-current",
        fundo,
        texto,
      )}
    >
      <Icone aria-hidden className="size-3.5 shrink-0" />
      {rxx && <span className="font-mono">{doOutro && pendente ? rxx : `${rxx} `}</span>}
      {doOutro ? !pendente && "em WIP" : nome}
    </span>
  );
  if (!pendente) return selo;
  // Em texto corrido: em coluna estreita, o relógio e o que ele diz passam juntos para a linha de baixo.
  return (
    <span className="leading-6">
      {selo}{" "}
      <span className={cn("inline-flex items-center gap-1 align-middle text-xs whitespace-nowrap", texto)}>
        <Clock aria-hidden className="size-3.5 shrink-0" />
        esperando decisão
      </span>
    </span>
  );
}

/** `rxx`: quando fala de outra revisão que não a da linha. */
export const EtiquetaDeDevolvida = ({ rxx }: { rxx?: string }) => (
  <span className="inline-flex w-fit items-center gap-1 rounded-sm bg-validation-error-bg px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-validation-error-fg">
    <Undo2 aria-hidden className="size-3.5 shrink-0" />
    {rxx ? (
      <>
        <span className="font-mono">{`${rxx} `}</span>devolvida
      </>
    ) : (
      "Devolvida"
    )}
  </span>
);
