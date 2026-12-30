import { cn } from "cn";
import type { ReactNode } from "react";
import { SUPERFICIE } from "./Cartao";

/** A lista rola dentro do seu cartão; o painel, quando aberto, é outro cartão ao lado dela. */
export function ListaComPainel({
  titulo,
  acoes,
  lateral,
  rodape,
  painel,
  emCartoes,
  children,
}: {
  titulo?: ReactNode;
  acoes?: ReactNode;
  /** Outro cartão, antes da lista. */
  lateral?: ReactNode;
  /** Dentro do cartão da lista, sempre à vista. */
  rodape?: ReactNode;
  painel?: ReactNode;
  /** Cada item já é um cartão, e a lista não precisa de outro em volta. */
  emCartoes?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4 md:px-6 md:pb-6",
        titulo && "pt-3 md:pt-5",
        emCartoes && "mx-auto max-w-312",
      )}
    >
      <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2">
        {titulo}
        {/* No celular, mais de uma ação ocupa a linha inteira, e a primeira começa junto do título. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 max-sm:gap-x-2 max-sm:has-[>:nth-child(2)]:grow max-sm:has-[>:nth-child(2)]:justify-start">
          {acoes}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-start gap-4">
        {lateral}
        {rodape ? (
          <div className={cn(SUPERFICIE, "@container/lista flex max-h-full min-w-0 flex-1 flex-col overflow-hidden")}>
            <div className="min-h-0 overflow-auto">{children}</div>
            {rodape}
          </div>
        ) : (
          <div
            className={cn(
              "max-h-full min-w-0 flex-1 overflow-auto",
              // A folga deixa aparecer a sombra dos cartões das bordas.
              emCartoes ? "-m-1 p-1" : SUPERFICIE,
            )}
          >
            {children}
          </div>
        )}
        {painel}
      </div>
    </div>
  );
}
