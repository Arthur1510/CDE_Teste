"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { nomeDoEstado } from "./RevisionStatusBadge";

export interface FaseComPrancha {
  readonly nome: string;
  readonly atual: boolean;
  readonly endereco: string;
  /** A que a página dela abre. */
  readonly revisao: { readonly rxx: string; readonly estado: EstadoDaRevisao };
}

const LINK =
  "inline-flex items-center rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

/** Só as fases em que a pessoa vê alguma revisão: a falta das outras não é explicada aqui. */
export function FasesDaPrancha({
  fases,
  enderecoDasFases,
  compacto = false,
}: {
  fases: readonly FaseComPrancha[];
  enderecoDasFases: string;
  compacto?: boolean;
}) {
  if (compacto) {
    const faseAtual = fases.find((fase) => fase.atual);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={`Fase atual: ${faseAtual?.nome ?? "Fases desta prancha"}. Ver outras fases`}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-selected/70 px-2 text-xs font-semibold text-primary-strong transition-colors outline-none hover:bg-selected focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-selected"
            />
          }
        >
          <span>{faseAtual?.nome ?? "Fases"}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Fases desta prancha</DropdownMenuLabel>
            {fases.map(({ nome, atual, endereco, revisao }) =>
              atual ? (
                <DropdownMenuItem
                  key={nome}
                  disabled
                  aria-current="page"
                  className="min-h-10 justify-between gap-2 px-3 data-disabled:opacity-100"
                >
                  <span className="font-semibold text-foreground">{nome}</span>
                  <span className="flex items-center gap-1 text-xs font-semibold text-primary">
                    atual
                    <Check aria-hidden className="size-3.5" />
                  </span>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  key={nome}
                  className="min-h-10 justify-between gap-2 px-3"
                  render={<Link href={endereco} prefetch={false} />}
                >
                  <span className="font-medium">{nome}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{revisao.rxx}</span> {nomeDoEstado(revisao.estado)}
                  </span>
                </DropdownMenuItem>
              ),
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="min-h-10 px-3 font-semibold text-primary"
            render={<Link href={enderecoDasFases} prefetch={false} />}
          >
            Entender fases e estados
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <nav aria-label="Fases desta prancha" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs max-md:flex-col max-md:items-start max-md:gap-y-0">
      <span aria-hidden className="text-muted-foreground max-md:hidden">
        Fases desta prancha:
      </span>
      {fases.map(({ nome, atual, endereco, revisao }) =>
        atual ? (
          <span key={nome} aria-current="page" className="inline-flex items-center font-bold max-md:min-h-11">
            {nome}
          </span>
        ) : (
          <Link key={nome} href={endereco} prefetch={false} className={LINK}>
            <span>
              {nome}, <span className="font-mono">{revisao.rxx}</span> {nomeDoEstado(revisao.estado)}
            </span>
          </Link>
        ),
      )}
      <Link href={enderecoDasFases} prefetch={false} className={LINK}>
        Entender fases e estados
      </Link>
    </nav>
  );
}
