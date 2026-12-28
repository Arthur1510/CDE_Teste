import { cn } from "cn";
import type { ComponentProps } from "react";

export const SUPERFICIE = "rounded-xl bg-card shadow-cartao";

/** O fundo da página é cinza: todo conteúdo fica sobre um cartão branco. */
export const Cartao = ({ className, ...propriedades }: ComponentProps<"div">) => (
  <div className={cn(SUPERFICIE, "min-w-0 p-4 md:p-5", className)} {...propriedades} />
);

export const TituloDoCartao = ({ className, ...propriedades }: ComponentProps<"h2">) => (
  <h2 className={cn("text-base leading-6 font-bold", className)} {...propriedades} />
);
