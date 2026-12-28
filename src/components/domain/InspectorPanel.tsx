"use client";

import { X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useConsultaDeMidia } from "../hooks/use-consulta-de-midia";
import { useFocoEmprestado } from "../hooks/use-foco-emprestado";

const TELA_LARGA = "(min-width: 1024px)";

interface Propriedades {
  readonly titulo: string;
  readonly aoFechar: () => void;
  readonly children: ReactNode;
}

/** Ao lado da lista; em telas estreitas, por cima dela. Fecha com Esc e devolve o foco a quem o abriu. */
export function InspectorPanel(propriedades: Propriedades) {
  return useConsultaDeMidia(TELA_LARGA) ? <PainelFixo {...propriedades} /> : <PainelSobreposto {...propriedades} />;
}

const TITULO = "min-w-0 pt-0.5 text-lg font-semibold outline-none wrap-anywhere";
const CORPO = "grid grid-cols-1 content-start gap-4 overflow-auto px-4 pt-1 pb-6";

function PainelFixo({ titulo, aoFechar, children }: Propriedades) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  return (
    <aside
      aria-labelledby={id}
      onKeyDown={(evento) => evento.key === "Escape" && aoFechar()}
      className="flex w-110 shrink-0 flex-col border-l"
    >
      <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-2">
        <h2 id={id} ref={cabecalho} tabIndex={-1} className={TITULO}>
          {titulo}
        </h2>
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={aoFechar}>
          <X />
        </Button>
      </div>
      <div className={CORPO}>{children}</div>
    </aside>
  );
}

function PainelSobreposto({ titulo, aoFechar, children }: Propriedades) {
  return (
    <Sheet open onOpenChange={(aberto) => !aberto && aoFechar()}>
      <SheetContent
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-full data-[side=right]:max-w-none data-[side=right]:sm:max-w-110"
      >
        <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-2">
          <SheetTitle className={TITULO}>{titulo}</SheetTitle>
          <Button variant="ghost" className="size-11" aria-label="Fechar" onClick={aoFechar}>
            <X />
          </Button>
        </div>
        <div className={CORPO}>{children}</div>
      </SheetContent>
    </Sheet>
  );
}
