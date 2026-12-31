"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HistoricoRevisoes, type RevisaoNoHistorico } from "@/components/domain/HistoricoRevisoes";
import { retomarRevisao } from "./actions";
import { BaixarDaLinha } from "./baixar";
import { explicar } from "./paineis";

/** A mesma lista no painel lateral e na página do documento. */
export function Revisoes({
  projetoId,
  documentoId,
  revisoes,
}: {
  projetoId: string;
  documentoId: string;
  revisoes: readonly RevisaoNoHistorico[];
}) {
  const router = useRouter();
  return (
    <HistoricoRevisoes
      revisoes={revisoes}
      baixar={(pedido) => <BaixarDaLinha projetoId={projetoId} {...pedido} />}
      retomar={(revisaoId, motivo) =>
        explicar(
          retomarRevisao({ projetoId, documentoId, revisaoId, motivo }),
          "Esta revisão não existe mais ou você não tem mais acesso a ela.",
        )
      }
      aoRetomar={(rxx) => {
        toast.success(`${rxx} retomada`);
        router.refresh();
      }}
    />
  );
}
