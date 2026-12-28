import { Suspense, type ReactNode } from "react";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";

/** Só depois de a página ter conferido o acesso: daqui em diante o status já foi enviado. */
export const ListaDaAba = ({ colunas, children }: { colunas: readonly string[]; children: ReactNode }) => (
  <DataTableComFalha>
    <Suspense
      fallback={
        <ListaComPainel>
          <DataTableCarregando colunas={colunas} />
        </ListaComPainel>
      }
    >
      {children}
    </Suspense>
  </DataTableComFalha>
);
