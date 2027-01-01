import { DataTableCarregando } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Skeleton } from "@/components/ui/skeleton";
import type { VisaoDeApontamentos } from "./endereco";

export function ApontamentosCarregando({ visao = "cards" }: { readonly visao?: VisaoDeApontamentos }) {
  return (
    <ListaComPainel
      titulo={<TituloDaPagina>Apontamentos</TituloDaPagina>}
      semCartaoNaLista={visao === "cards" || visao === "kanban"}
      topoRolaNoCelular
      acoes={
        <div className="flex items-center gap-2">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-10 w-40" />
        </div>
      }
      topo={
        <div aria-hidden className="grid gap-2.5 border-b border-divider p-3 md:p-4">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 flex-1 basis-56 md:h-10" />
            <Skeleton className="h-11 w-28 md:hidden" />
            <Skeleton className="hidden h-10 w-36 md:block" />
            <Skeleton className="hidden h-10 w-44 md:block" />
          </div>
          <div className="hidden flex-wrap gap-2 md:flex">
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-10 w-44" />
            <Skeleton className="h-10 w-44" />
            <Skeleton className="h-10 w-44" />
          </div>
        </div>
      }
      rodape={
        <div className="flex min-h-12 items-center border-t border-divider px-4">
          <Skeleton className="h-4 w-32" />
        </div>
      }
    >
      {visao === "tabela" ? (
        <DataTableCarregando
          colunas={[
            { titulo: "Apontamento" },
            { titulo: "Pavimento" },
            { titulo: "Prioridade" },
            { titulo: "Responsável" },
            { titulo: "Prazo" },
            { titulo: "Status" },
            { titulo: "Visibilidade" },
            { titulo: "Anexos" },
          ]}
        />
      ) : visao === "kanban" ? (
        <div role="status">
          <span className="sr-only">Carregando…</span>
          <div aria-hidden className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, coluna) => (
              <div key={coluna} className="grid gap-3 rounded-xl bg-surface p-3">
                <Skeleton className="h-5 w-28" />
                <div className="grid gap-2.5">
                  <Skeleton className="h-28 w-full rounded-xl" />
                  <Skeleton className="h-28 w-full rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">Carregando…</span>
          <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4">
            {Array.from({ length: 6 }, (_, indice) => (
              <div key={indice} className="grid gap-3 rounded-xl bg-card p-4 shadow-cartao md:p-5">
                <div className="flex gap-2">
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24" />
                </div>
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-4 w-3/5" />
                <div className="flex justify-between pt-1">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-20" />
                </div>
                <div className="flex justify-between border-t border-divider pt-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-24" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ListaComPainel>
  );
}
