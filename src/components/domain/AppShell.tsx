import Link from "next/link";
import type { ReactNode } from "react";
import type { ItemDeMenu, Tela } from "@/core/domain/menu";
import { RailMenu } from "./RailMenu";
import { UserMenu } from "./UserMenu";

export interface ProjetoNoShell {
  readonly id: string;
  readonly nome: string;
  readonly menu: readonly ItemDeMenu[];
  readonly telaAtual: Tela;
}

/** Cada página o monta com o que o servidor acabou de ler: em um layout, o menu ficaria o do projeto anterior. */
export function AppShell({
  pessoa,
  projeto,
  sair,
  children,
}: {
  pessoa: { readonly nome: string; readonly papel?: string };
  projeto?: ProjetoNoShell;
  sair: (dados: Record<string, never>) => Promise<unknown>;
  children: ReactNode;
}) {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 bg-shell px-2 text-shell-foreground md:px-3">
        <div className="flex min-w-0 items-center gap-1">
          <span className="px-1 text-xs font-semibold">CDE</span>
          <Link
            href="/projetos"
            title={projeto && "Trocar de projeto"}
            className="flex h-11 min-w-0 items-center rounded-md px-2 font-semibold outline-none hover:underline focus-visible:ring-3 focus-visible:ring-shell-foreground"
          >
            <span className="truncate">{projeto?.nome ?? "Meus projetos"}</span>
          </Link>
        </div>
        <div className="max-w-1/2 min-w-0">
          <UserMenu nome={pessoa.nome} papel={pessoa.papel} sair={sair} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 max-md:flex-col-reverse">
        {projeto && <RailMenu projetoId={projeto.id} itens={projeto.menu} atual={projeto.telaAtual} />}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
