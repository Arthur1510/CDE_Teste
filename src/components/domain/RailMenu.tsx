"use client";

import { cn } from "cn";
import { FileText, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ItemDeMenu, Tela } from "@/core/domain/menu";

/** Cada feature acrescenta aqui a tela que entrega, junto com `TELAS_ENTREGUES`. */
const DESTINOS: Partial<Record<Tela, { caminho: string; Icone: LucideIcon }>> = {
  DOCUMENTOS: { caminho: "documentos", Icone: FileText },
  CONFIGURACOES: { caminho: "configuracoes/projeto", Icone: SlidersHorizontal },
};

const ANIMA_A_LARGURA = "transition-[width] duration-200 ease-out motion-reduce:transition-none";

/**
 * Os itens vêm do servidor, só os permitidos. Em telas estreitas, vira a barra inferior, com texto.
 * `fixado` vale nas telas amplas e `sobreposto`, nas médias. Quem escolhe entre os dois é o CSS, porque o
 * servidor não sabe a largura da tela.
 */
export function RailMenu({
  ref,
  id,
  projetoId,
  itens,
  atual,
  fixado,
  sobreposto,
  comDicas,
  aoEscolher,
}: {
  ref: Ref<HTMLElement>;
  id: string;
  projetoId: string;
  itens: readonly ItemDeMenu[];
  atual: Tela;
  fixado: boolean;
  sobreposto: boolean;
  comDicas: boolean;
  aoEscolher: () => void;
}) {
  return (
    <div className={cn("relative shrink-0 md:w-12", ANIMA_A_LARGURA, fixado && "amplo:w-56")}>
      <nav
        ref={ref}
        id={id}
        aria-label="Navegação do projeto"
        className={cn(
          "flex gap-1 bg-background p-1 max-md:border-t md:absolute md:inset-y-0 md:left-0 md:z-30 md:w-12 md:flex-col md:overflow-x-hidden md:border-r",
          ANIMA_A_LARGURA,
          fixado && "amplo:w-56",
          sobreposto && "md:max-amplo:w-56 md:max-amplo:shadow-lg",
        )}
      >
        {itens.map(({ tela, nome }) => {
          const destino = DESTINOS[tela];
          if (!destino) return null;
          const { caminho, Icone } = destino;
          return (
            <Tooltip key={tela} disabled={!comDicas}>
              <TooltipTrigger
                render={
                  <Link
                    href={`/p/${projetoId}/${caminho}`}
                    aria-current={tela === atual ? "page" : undefined}
                    onClick={aoEscolher}
                    className={cn(
                      "flex shrink-0 items-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:text-primary",
                      "max-md:h-13 max-md:flex-1 max-md:flex-col max-md:justify-center max-md:gap-0.5",
                      "md:h-10 md:gap-3 md:px-2.5 md:aria-[current=page]:rounded-l-none md:aria-[current=page]:bg-selected md:aria-[current=page]:shadow-[inset_3px_0_0_var(--primary)]",
                    )}
                  />
                }
              >
                <Icone aria-hidden className="size-5 shrink-0" />
                <span
                  className={cn(
                    "font-semibold whitespace-nowrap max-md:text-xs md:sr-only",
                    fixado && "amplo:not-sr-only",
                    sobreposto && "md:max-amplo:not-sr-only",
                  )}
                >
                  {nome}
                </span>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-md:hidden">
                {nome}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </div>
  );
}
