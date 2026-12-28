import { cn } from "cn";
import type { ReactNode } from "react";

const LARGURAS = { formulario: "max-w-160", edicao: "max-w-300" } as const;

/** Conteúdo que não precisa da largura toda fica no centro, e não encostado no menu. */
export const ColunaCentral = ({
  largura,
  children,
}: {
  largura: keyof typeof LARGURAS;
  children: ReactNode;
}) => (
  <div className="@container-size min-h-0 flex-1 overflow-auto px-4 pt-4 pb-6 md:scroll-pb-24 md:px-6">
    <div data-slot="coluna-central" className={cn("mx-auto w-full", LARGURAS[largura])}>
      {children}
    </div>
  </div>
);
