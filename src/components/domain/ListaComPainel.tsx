import type { ReactNode } from "react";

/** A lista rola por dentro; o painel, quando aberto, fica ao lado dela. */
export function ListaComPainel({
  titulo,
  acoes,
  painel,
  children,
}: {
  titulo?: ReactNode;
  acoes?: ReactNode;
  painel?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 md:px-6">
          {titulo}
          {acoes}
        </div>
        <div className="min-h-0 flex-1 overflow-auto border-t">{children}</div>
      </div>
      {painel}
    </div>
  );
}
