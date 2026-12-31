import type { ReactNode } from "react";

export const TituloDaPagina = ({ children }: { children: ReactNode }) => (
  <h1 tabIndex={-1} data-foco-reserva className="text-2xl font-bold outline-none">
    {children}
  </h1>
);
