"use client";

import { cn } from "cn";
import { CircleCheck, ClipboardList, FileText, History, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ItemDeMenu, Tela } from "@/core/domain/menu";

/** Cada feature acrescenta aqui a tela que entrega, junto com `TELAS_ENTREGUES`. */
const DESTINOS: Partial<Record<Tela, { caminho: string; Icone: LucideIcon }>> = {
  DOCUMENTOS: { caminho: "documentos", Icone: FileText },
  APROVACOES: { caminho: "aprovacoes", Icone: CircleCheck },
  APONTAMENTOS: { caminho: "apontamentos", Icone: ClipboardList },
  AUDITORIA: { caminho: "auditoria", Icone: History },
  CONFIGURACOES: { caminho: "configuracoes/projeto", Icone: SlidersHorizontal },
};

const ANIMA_A_LARGURA = "md:transition-[width] duration-200 ease-out motion-reduce:transition-none";

/** Sobre o ícone ou, com o nome à vista, no fim da linha. O link já diz o número a quem usa leitor de tela. */
const Contador = ({ contagem, fixado, sobreposto }: { contagem: number; fixado: boolean; sobreposto: boolean }) => (
  <strong
    aria-hidden
    className={cn(
      "absolute top-1.5 left-1/2 ml-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-highlight px-1 text-xs leading-none font-bold text-highlight-foreground tabular-nums",
      "md:top-0 md:right-0 md:left-auto md:ml-auto",
      fixado && "amplo:static",
      sobreposto && "md:max-amplo:static",
    )}
  >
    {contagem > 99 ? "99+" : contagem}
  </strong>
);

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
    <div className={cn("relative shrink-0 md:w-16", ANIMA_A_LARGURA, fixado && "amplo:w-60")}>
      <nav
        ref={ref}
        id={id}
        aria-label="Navegação do projeto"
        className={cn(
          "flex bg-card max-md:w-full max-md:overflow-hidden max-md:shadow-barra md:absolute md:inset-y-0 md:left-0 md:z-30 md:w-16 md:flex-col md:gap-1 md:overflow-x-hidden md:px-3 md:py-4",
          ANIMA_A_LARGURA,
          fixado && "amplo:w-60",
          sobreposto && "md:max-amplo:w-60 md:max-amplo:shadow-lg",
        )}
      >
        {itens.map(({ tela, nome, contagem = 0 }) => {
          const destino = DESTINOS[tela];
          if (!destino) return null;
          const { caminho, Icone } = destino;
          return (
            <Tooltip key={tela} disabled={!comDicas}>
              <TooltipTrigger
                render={
                  <Link
                    href={`/p/${projetoId}/${caminho}`}
                    aria-label={
                      contagem > 0
                        ? `${nome}, ${contagem} ${tela === "APROVACOES" ? "para decidir" : "pendentes"}`
                        : undefined
                    }
                    aria-current={tela === atual ? "page" : undefined}
                    onClick={aoEscolher}
                    className={cn(
                      "relative flex shrink-0 items-center outline-none not-aria-[current=page]:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring",
                      "max-md:h-16 max-md:min-w-0 max-md:flex-auto max-md:flex-col max-md:justify-center max-md:gap-0.5 max-md:px-1 max-md:text-muted-foreground max-md:focus-visible:ring-inset max-md:aria-[current=page]:bg-selected max-md:aria-[current=page]:text-primary max-md:aria-[current=page]:not-focus-visible:shadow-[inset_0_3px_0_var(--primary)]",
                      "md:h-11 md:gap-3.5 md:rounded-lg md:px-2.5 md:aria-[current=page]:bg-primary md:aria-[current=page]:text-primary-foreground md:aria-[current=page]:focus-visible:ring-offset-2",
                    )}
                  />
                }
              >
                <Icone aria-hidden className="size-5 shrink-0" />
                <span
                  className={cn(
                    "font-semibold whitespace-nowrap max-md:max-w-full max-md:truncate max-md:text-center max-md:text-[10px] max-md:leading-tight md:sr-only",
                    fixado && "amplo:not-sr-only",
                    sobreposto && "md:max-amplo:not-sr-only",
                  )}
                >
                  {nome}
                </span>
                {contagem > 0 && <Contador contagem={contagem} fixado={fixado} sobreposto={sobreposto} />}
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
