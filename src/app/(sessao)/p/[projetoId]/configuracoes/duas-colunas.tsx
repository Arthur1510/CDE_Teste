import type { ReactNode } from "react";
import { Cartao } from "@/components/domain/Cartao";
import { ColunaCentral } from "@/components/domain/ColunaCentral";

/** O que se edita e, ao lado, o que resulta disso: a lateral fica à vista e, se não couber, rola sozinha. */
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
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] amplo:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div className="min-w-0">{children}</div>
      <aside aria-label={rotuloDaLateral} className="min-w-0 lg:sticky lg:top-0">
        <Cartao className="grid grid-cols-1 gap-6 lg:max-h-[100cqh] lg:overflow-auto">{lateral}</Cartao>
      </aside>
    </div>
  </ColunaCentral>
);
