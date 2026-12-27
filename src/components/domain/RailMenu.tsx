"use client";

import { cn } from "cn";
import { FileText, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ItemDeMenu, Tela } from "@/core/domain/menu";

/** Cada feature acrescenta aqui a tela que entrega, junto com `TELAS_ENTREGUES`. */
const DESTINOS: Partial<Record<Tela, { caminho: string; Icone: LucideIcon }>> = {
  DOCUMENTOS: { caminho: "documentos", Icone: FileText },
  CONFIGURACOES: { caminho: "configuracoes/projeto", Icone: SlidersHorizontal },
};

/** Os itens vêm do servidor, só os permitidos. Em telas estreitas, vira a barra inferior, com texto. */
export function RailMenu({
  projetoId,
  itens,
  atual,
}: {
  projetoId: string;
  itens: readonly ItemDeMenu[];
  atual: Tela;
}) {
  return (
    <TooltipProvider>
      <nav
        aria-label="Navegação do projeto"
        className="flex shrink-0 gap-1 bg-background p-1 max-md:border-t md:w-12 md:flex-col md:border-r"
      >
        {itens.map(({ tela, nome }) => {
          const destino = DESTINOS[tela];
          if (!destino) return null;
          const { caminho, Icone } = destino;
          return (
            <Tooltip key={tela}>
              <TooltipTrigger
                render={
                  <Link
                    href={`/p/${projetoId}/${caminho}`}
                    aria-current={tela === atual ? "page" : undefined}
                    className={cn(
                      "flex items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring",
                      "aria-[current=page]:text-primary max-md:h-13 max-md:flex-1 max-md:flex-col max-md:gap-0.5 md:size-10 md:aria-[current=page]:bg-selected",
                    )}
                  />
                }
              >
                <Icone aria-hidden className="size-5" />
                <span className="text-xs font-semibold md:sr-only">{nome}</span>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-md:hidden">
                {nome}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </TooltipProvider>
  );
}
