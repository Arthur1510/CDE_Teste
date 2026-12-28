import type { ReactNode } from "react";
import { ColunaCentral } from "@/components/domain/ColunaCentral";

/** O que se edita e, ao lado, o que resulta disso. */
export const DuasColunas = ({
  lateral,
  rotuloDaLateral,
  children,
}: {
  lateral: ReactNode;
  rotuloDaLateral: string;
  children: ReactNode;
}) => (
  <ColunaCentral largura="edicao">
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0">{children}</div>
      <aside aria-label={rotuloDaLateral} className="grid min-w-0 gap-6 lg:sticky lg:top-0">
        {lateral}
      </aside>
    </div>
  </ColunaCentral>
);
