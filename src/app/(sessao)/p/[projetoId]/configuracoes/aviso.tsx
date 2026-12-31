import { cn } from "cn";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export const Aviso = ({ className, children }: { className?: string; children: ReactNode }) => (
  <p className={cn("flex gap-2 rounded-lg bg-status-wip-bg px-3 py-2 text-status-wip-fg", className)}>
    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
    <span className="min-w-0">{children}</span>
  </p>
);

/**
 * Sempre igual, sem dizer se há documentos: a aba Equipes também é lida pelo administrador geral, que não os vê. A região
 * fica na tela mesmo vazia, para que o leitor de tela anuncie o aviso quando ele surgir.
 */
export const AvisoDaTrocaDeEquipe = ({ mudou }: { mudou: boolean }) => (
  <div role="status">
    {mudou && (
      <Aviso className="mt-2">
        Ao salvar, o que está em elaboração (WIP) muda de mãos: a equipe que recebe a disciplina passa a vê-lo, e a que a
        perde deixa de vê-lo.
      </Aviso>
    )}
  </div>
);
