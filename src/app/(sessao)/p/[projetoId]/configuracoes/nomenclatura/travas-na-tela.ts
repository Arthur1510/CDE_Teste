import type { TravasDoPadrao } from "@/core/domain/padrao-nomenclatura";
import type { CampoNaTela, Rascunho, TipoNaTela } from "./rascunho";

/**
 * As travas protegem o que está salvo. O que só existe no rascunho ainda pode mudar, e o que saiu dele pode voltar: sem
 * isso, quem já tinha mexido quando o primeiro documento chegou não conseguiria desfazer.
 */
export interface SituacaoDasTravas {
  readonly travas: TravasDoPadrao;
  readonly salvo: Rascunho;
  readonly rascunho: Rascunho;
}

type CampoQueIdentifica = "TIPO" | "EXTRA";
const identificaAPrancha = (tipo: CampoNaTela["tipo"]): tipo is CampoQueIdentifica => tipo === "TIPO" || tipo === "EXTRA";

const quantos = ({ campos }: Rascunho, procurado: CampoNaTela["tipo"]) =>
  campos.filter(({ tipo }) => tipo === procurado).length;

export const motivoParaNaoIncluir = (
  tipo: CampoNaTela["tipo"],
  { travas, salvo, rascunho }: SituacaoDasTravas,
): string | null => (identificaAPrancha(tipo) && quantos(rascunho, tipo) >= quantos(salvo, tipo) ? travas.campos : null);

export const motivoParaNaoTirar = (campo: CampoNaTela, { travas, salvo }: SituacaoDasTravas): string | null =>
  identificaAPrancha(campo.tipo) && salvo.campos.some(({ tipo, id }) => tipo === campo.tipo && id === campo.id)
    ? travas.campos
    : null;

export const motivoParaManterFolha = ({ travas, salvo, rascunho }: SituacaoDasTravas): string | null =>
  rascunho.folha.prefixo === salvo.folha.prefixo && rascunho.folha.digitos === salvo.folha.digitos ? travas.folha : null;

/** Pela linha, e não só pelo código: digitá-lo em uma linha nova não pode prendê-la. */
export const motivoParaManterTipo = (
  { chave, codigo }: TipoNaTela,
  { travas, salvo }: SituacaoDasTravas,
): string | null =>
  salvo.tipos.some((tipo) => tipo.chave === chave && tipo.codigo === codigo)
    ? (travas.tipos.find((trava) => trava.codigo === codigo)?.motivo ?? null)
    : null;
