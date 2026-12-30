"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export interface Aba {
  readonly nome: string;
  readonly endereco: string;
  readonly atual: boolean;
}

/**
 * Em telas estreitas as abas rolam, e a atual poderia ficar fora da vista, também ao estreitar a janela. O respiro no fim compensa a
 * rolagem, que só para em pixels inteiros e cortaria uma fração da última.
 */
export function Abas({ rotulo, abas }: { rotulo: string; abas: readonly Aba[] }) {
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
      className="mx-4 flex shrink-0 overflow-x-auto border-b pr-px md:mx-6"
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
