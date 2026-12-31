"use client";

import { X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useConsultaDeMidia } from "../hooks/use-consulta-de-midia";
import { focoDeReserva, podeReceberDeVolta, useFocoEmprestado } from "../hooks/use-foco-emprestado";
import { temTextoPorEnviar } from "../lib/texto-por-enviar";
import { SUPERFICIE } from "./Cartao";

const TELA_LARGA = "(min-width: 1024px)";

interface Propriedades {
  readonly titulo: string;
  readonly aoFechar: () => void;
  /** Ao lado da lista, fica à vista enquanto o resto rola. Em telas estreitas tomaria quase tudo, e rola junto. */
  readonly topo?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Ao lado da lista; em telas estreitas, por cima dela. Fecha com Esc e devolve o foco a quem o abriu. O servidor não sabe
 * a largura e desenha o fixo, que o CSS esconde nas estreitas até o navegador trocá-lo.
 */
export function InspectorPanel(propriedades: Propriedades) {
  return useConsultaDeMidia(TELA_LARGA) ? <PainelFixo {...propriedades} /> : <PainelSobreposto {...propriedades} />;
}

const TITULO = "min-w-0 pt-1.5 text-lg font-bold outline-none wrap-anywhere";
const TOPO = "grid shrink-0 grid-cols-1 gap-3 px-4 pb-3 lg:px-5";
const CORPO = "grid grid-cols-1 content-start gap-4 px-(--lado) pt-1 pb-6 [--lado:--spacing(4)] lg:pb-5 lg:[--lado:--spacing(5)]";

function PainelFixo({ titulo, aoFechar, topo, children }: Propriedades) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  return (
    <aside
      aria-labelledby={id}
      // O Esc que fecha um menu do painel também chega aqui, embora o menu esteja em outro lugar da página.
      onKeyDown={({ key, currentTarget, target }) => {
        if (key === "Escape" && currentTarget.contains(target as Node) && !temTextoPorEnviar(currentTarget)) aoFechar();
      }}
      className={cn(SUPERFICIE, "flex max-h-full w-90 shrink-0 flex-col max-lg:hidden amplo:w-105")}
    >
      <div className="flex items-start justify-between gap-2 pt-4 pr-3 pb-2 pl-5">
        <h2 id={id} ref={cabecalho} tabIndex={-1} data-foco-reserva className={TITULO}>
          {titulo}
        </h2>
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={aoFechar}>
          <X />
        </Button>
      </div>
      {topo && <div className={TOPO}>{topo}</div>}
      <div className={cn(CORPO, "overflow-auto")}>{children}</div>
    </aside>
  );
}

function PainelSobreposto({ titulo, aoFechar, topo, children }: Propriedades) {
  const [anterior] = useState(() => document.activeElement);
  const corpo = useRef<HTMLDivElement>(null);
  return (
    // "Fechar" não passa por aqui: só o Esc e o toque fora do painel.
    <Sheet open onOpenChange={(aberto) => !aberto && !temTextoPorEnviar(corpo.current) && aoFechar()}>
      <SheetContent
        showCloseButton={false}
        finalFocus={() => podeReceberDeVolta(anterior) || focoDeReserva()}
        className="gap-0 data-[side=right]:w-full data-[side=right]:max-w-none data-[side=right]:sm:max-w-110"
      >
        <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-2">
          <SheetTitle tabIndex={-1} data-foco-reserva className={TITULO}>{titulo}</SheetTitle>
          <Button variant="ghost" className="size-11" aria-label="Fechar" onClick={aoFechar}>
            <X />
          </Button>
        </div>
        <div ref={corpo} className="min-h-0 flex-1 overflow-auto">
          {topo && <div className={TOPO}>{topo}</div>}
          <div className={CORPO}>{children}</div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** O que é destrutivo vem depois do formulário: o painel abre no que a pessoa veio ver ou mudar. */
export const RodapeDoPainel = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-4 border-t border-divider pt-4 empty:hidden">{children}</div>
);
