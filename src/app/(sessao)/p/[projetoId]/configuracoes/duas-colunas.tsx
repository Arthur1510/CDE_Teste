import type { ReactNode } from "react";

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
  <div className="min-h-0 flex-1 overflow-auto">
    <div className="grid max-w-300 grid-cols-1 items-start gap-8 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0">{children}</div>
      <aside aria-label={rotuloDaLateral} className="grid min-w-0 gap-6 lg:sticky lg:top-4">
        {lateral}
      </aside>
    </div>
  </div>
);
