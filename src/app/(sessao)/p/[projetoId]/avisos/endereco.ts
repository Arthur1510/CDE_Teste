import type { FiltroDeAvisos } from "@/core/ports/notificacao-repository";
import type { DestinoDoAviso } from "@/core/use-cases/listar-avisos";
import { enderecoDosApontamentos } from "../apontamentos/endereco";
import { enderecoDasAprovacoes } from "../aprovacoes/endereco";
import { enderecoDoDocumento, enderecoDosDocumentos } from "../documentos/endereco";

/** O que está no padrão não aparece na URL. */
export function enderecoDosAvisos(
  projetoId: string,
  { filtro = "NAO_LIDOS", pagina = 1 }: { readonly filtro?: FiltroDeAvisos; readonly pagina?: number } = {},
): string {
  const consulta = new URLSearchParams({
    ...(filtro === "TODOS" && { filtro: "todos" }),
    ...(pagina > 1 && { pagina: String(pagina) }),
  });
  return `/p/${projetoId}/avisos${consulta.size > 0 ? `?${consulta}` : ""}`;
}

export function enderecoDoDestino(projetoId: string, destino: DestinoDoAviso): string {
  switch (destino.tipo) {
    case "PEDIDO":
      return enderecoDasAprovacoes(projetoId, { item: destino.revisaoId });
    case "REVISAO":
      return enderecoDoDocumento(projetoId, destino.documentoId, { rxx: destino.rxx });
    case "APONTAMENTO":
      return enderecoDosApontamentos(projetoId, { apontamentoId: destino.apontamentoId });
    case "PASTA": {
      const { disciplinaId, fase, pastaId } = destino;
      return enderecoDosDocumentos(projetoId, { lugar: { disciplinaId, fase, pastaId } });
    }
  }
}
