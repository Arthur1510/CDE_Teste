import type { ReactNode } from "react";

export const TituloDaPagina = ({ children }: { children: ReactNode }) => (
  <h1 className="text-2xl font-bold">{children}</h1>
);
