"use client";

import { cn } from "cn";
import { ChevronDown, Menu } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ItemDeMenu, TelaDoProjeto } from "@/core/domain/menu";
import { useConsultaDeMidia } from "../hooks/use-consulta-de-midia";
import { useMenuAberto } from "../hooks/use-menu-aberto";
import { BuscaDeDocumentos, type BuscaNaTela } from "./BuscaDeDocumentos";
import { RailMenu } from "./RailMenu";
import { SinoDeAvisos } from "./SinoDeAvisos";
import { UserMenu } from "./UserMenu";

/** O mesmo valor de `--breakpoint-amplo`, em globals.css. */
const TELA_AMPLA = "(min-width: 75rem)";

export interface ProjetoNoShell {
  readonly id: string;
  readonly nome: string;
  readonly menu: readonly ItemDeMenu[];
  readonly telaAtual: TelaDoProjeto;
  /** Nulo: sem sino. */
  readonly avisosNaoLidos: number | null;
  /** A última escolha da pessoa, lida no servidor. */
  readonly menuAberto: boolean;
  /** Só na tela Documentos: o que está sendo buscado. */
  readonly busca?: BuscaNaTela;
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
  const idDoMenu = useId();
  const menu = useRef<HTMLElement>(null);
  const sanduiche = useRef<HTMLButtonElement>(null);
  const [fixado, fixar] = useMenuAberto(projeto?.menuAberto ?? false);
  const [sobreposto, setSobreposto] = useState(false);
  const telaAmpla = useConsultaDeMidia(TELA_AMPLA);
  const aberto = telaAmpla ? fixado : sobreposto;

  useEffect(() => {
    if (!sobreposto || telaAmpla) return;
    menu.current?.querySelector("a")?.focus();
    const fecharFora = (evento: Event) => {
      const dentro = [menu, sanduiche].some(({ current }) => current?.contains(evento.target as Node));
      if (dentro) return;
      setSobreposto(false);
      if (evento.type === "pointerdown") {
        // Evita que o clique fora usado para fechar o menu sobreposto acione um item atrás dele.
        const absorver = (clique: MouseEvent) => {
          clique.preventDefault();
          clique.stopPropagation();
        };
        const limpar = () => {
          setTimeout(() => document.removeEventListener("click", absorver, { capture: true }), 0);
        };
        document.addEventListener("click", absorver, { capture: true, once: true });
        document.addEventListener("pointerup", limpar, { capture: true, once: true });
        document.addEventListener("pointercancel", limpar, { capture: true, once: true });
      }
    };
    const fecharComEsc = ({ key }: KeyboardEvent) => {
      if (key !== "Escape") return;
      setSobreposto(false);
      sanduiche.current?.focus();
    };
    document.addEventListener("pointerdown", fecharFora);
    document.addEventListener("focusin", fecharFora);
    document.addEventListener("keydown", fecharComEsc);
    return () => {
      document.removeEventListener("pointerdown", fecharFora);
      document.removeEventListener("focusin", fecharFora);
      document.removeEventListener("keydown", fecharComEsc);
    };
  }, [sobreposto, telaAmpla]);

  // O menu só tem Documentos para quem pode vê-los.
  const podeBuscar = projeto?.menu.some(({ tela }) => tela === "DOCUMENTOS");
  const rotulo = aberto ? "Fechar menu" : "Abrir menu";
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col">
        {/* A busca vem antes no DOM para o Tab seguir do projeto para a conta e o menu; na tela, fica entre os dois. */}
        <header
          className={cn(
            "relative z-40 flex min-h-14 shrink-0 items-center gap-x-2 bg-card px-2 shadow-barra max-md:flex-wrap md:h-14 md:pr-4",
            projeto ? "md:pl-3" : "md:pl-5",
          )}
        >
          {projeto && (
            <Tooltip>
              <TooltipTrigger
                ref={sanduiche}
                aria-label={rotulo}
                aria-expanded={aberto}
                aria-controls={idDoMenu}
                onClick={() => (telaAmpla ? fixar(!fixado) : setSobreposto(!sobreposto))}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring max-md:hidden"
              >
                <Menu aria-hidden className="size-5" />
              </TooltipTrigger>
              <TooltipContent side="bottom">{rotulo}</TooltipContent>
            </Tooltip>
          )}
          {projeto && podeBuscar && (
            <BuscaDeDocumentos
              projetoId={projeto.id}
              busca={projeto.busca}
              className="order-2 max-md:order-3 max-md:mx-2 max-md:mb-2 max-md:basis-[calc(100%-1rem)] md:mx-auto md:w-full md:max-w-111 md:min-w-40"
            />
          )}
          <div className="order-1 flex min-w-0 items-center gap-1 max-md:flex-1 max-md:basis-0">
            <span className="px-1 text-lg font-bold text-primary">CDE</span>
            <Link
              href="/projetos"
              title={projeto && "Trocar de projeto"}
              className="flex h-11 min-w-0 items-center gap-1 rounded-lg px-2 font-semibold outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
            >
              <span className="truncate">{projeto?.nome ?? "Meus projetos"}</span>
              {projeto && <ChevronDown aria-hidden className="size-4 shrink-0" />}
            </Link>
          </div>
          <div className={cn("order-2 flex max-w-1/2 min-w-0 items-center md:shrink-0", !podeBuscar && "ml-auto")}>
            {projeto && projeto.avisosNaoLidos !== null && (
              <SinoDeAvisos projetoId={projeto.id} naoLidos={projeto.avisosNaoLidos} atual={projeto.telaAtual === "AVISOS"} />
            )}
            <UserMenu nome={pessoa.nome} papel={pessoa.papel} sair={sair} />
          </div>
        </header>
        <div className="flex min-h-0 flex-1 max-md:flex-col-reverse">
          {projeto && (
            <RailMenu
              ref={menu}
              id={idDoMenu}
              projetoId={projeto.id}
              itens={projeto.menu}
              atual={projeto.telaAtual}
              fixado={fixado}
              sobreposto={sobreposto}
              comDicas={!aberto}
              aoEscolher={() => setSobreposto(false)}
            />
          )}
          <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
        </div>
      </div>
    </TooltipProvider>
  );
}
