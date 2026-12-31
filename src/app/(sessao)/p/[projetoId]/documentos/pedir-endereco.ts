import type { EnderecoDaPrancha } from "@/components/domain/PranchaViewer";
import { avisoDaRecusa } from "@/components/lib/falha-da-prancha";
import { abrirPrancha } from "./actions";

/** Registra que a pessoa abriu a prancha: só o visualizador, já na tela, o chama. */
export async function pedirEndereco(projetoId: string, arquivoId: string): Promise<EnderecoDaPrancha> {
  const resultado = await abrirPrancha({ projetoId, arquivoId });
  return resultado.ok ? { url: resultado.dados.url } : { recusa: avisoDaRecusa(resultado.erro) };
}
