import type { ReactNode } from "react";

/** "Ainda não há nada", com a próxima ação. */
export function EstadoVazio({ titulo, children, acao }: { titulo: string; children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-4 py-12 text-center">
      <p className="text-base font-bold">{titulo}</p>
      <p className="max-w-100 text-balance text-muted-foreground">{children}</p>
      {acao}
    </div>
  );
}
