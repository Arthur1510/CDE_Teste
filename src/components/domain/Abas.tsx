"use client";

import { cn } from "cn";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Skeleton } from "@/components/ui/skeleton";

export interface Aba {
  readonly nome: string;
  readonly endereco: string;
  readonly atual: boolean;
}

/** Enquanto os nomes, que trazem contagens, não chegam. Com a mesma altura. */
export const AbasCarregando = ({ quantas }: { quantas: number }) => (
  <div aria-hidden className="shrink-0 border-b px-4">
    <div className="flex h-11 items-center gap-6 md:h-10">
      {Array.from({ length: quantas }, (_, indice) => (
        <Skeleton key={indice} className="h-4 w-20" />
      ))}
    </div>
  </div>
);

/**
 * Em telas estreitas as abas rolam, e a atual poderia ficar fora da vista, também ao estreitar a janela. O respiro no fim compensa a
 * rolagem, que só para em pixels inteiros e cortaria uma fração da última.
 */
export function Abas({ rotulo, abas, className }: { rotulo: string; abas: readonly Aba[]; className?: string }) {
  const navegacao = useRef<HTMLElement>(null);
  const atual = abas.find((aba) => aba.atual)?.endereco;
  useEffect(() => {
    const aoMudarDeLargura = new ResizeObserver(([{ target }]) =>
      target.querySelector("[aria-current]")?.scrollIntoView({ inline: "center", block: "nearest" }),
    );
    aoMudarDeLargura.observe(navegacao.current!);
    return () => aoMudarDeLargura.disconnect();
  }, [atual]);

  return (
    <nav
      ref={navegacao}
      aria-label={rotulo}
      className={cn("mx-4 flex shrink-0 overflow-x-auto border-b pr-px md:mx-6", className)}
    >
      {abas.map(({ nome, endereco, atual }) => (
        <Link
          key={endereco}
          href={endereco}
          aria-current={atual ? "page" : undefined}
          className="flex h-11 items-center px-3 font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-primary aria-[current=page]:not-focus-visible:shadow-[inset_0_-3px_0_var(--primary)] md:h-10"
        >
          {nome}
        </Link>
      ))}
    </nav>
  );
}
