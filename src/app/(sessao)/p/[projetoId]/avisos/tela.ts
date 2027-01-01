import type { Aba } from "@/components/domain/Abas";
import type { AvisoNaTela, DiaDeAvisos, ItemNaTela } from "@/components/domain/ListaDeAvisos";
import { formatarDataHora, formatarDia, formatarHaQuanto } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { diaDoBrasil, diasEntre } from "@/core/domain/dia";
import type { AvisoListado, AvisosListados, ItemDoAviso } from "@/core/use-cases/listar-avisos";
import { enderecoDoDestino, enderecoDosAvisos } from "./endereco";

export type VazioDosAvisos =
  | { readonly motivo: "NENHUM" }
  | { readonly motivo: "TODOS_LIDOS"; readonly verTodos: string }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface TelaDeAvisos {
  readonly projetoId: string;
  readonly abas: readonly Aba[];
  readonly soNaoLidos: boolean;
  readonly dias: readonly DiaDeAvisos[];
  readonly vazio: VazioDosAvisos | null;
  /** Até onde a leitura alcança: o que chegar depois continua não lido. Nulo: não há nenhum aviso. */
  readonly ultimoId: string | null;
  readonly temNaoLidos: boolean;
  readonly paginas: { readonly resumo: string; readonly anterior: string | null; readonly proxima: string | null };
}

const HA = new Intl.RelativeTimeFormat("pt-BR", { numeric: "always" });
const MINUTO = 60_000;

/** Nas primeiras 24 horas, com minutos e horas; depois, "ontem" ou "há 5 dias". */
function formatarTempoDecorrido(antes: Date, depois: Date): string {
  const minutos = Math.floor((depois.getTime() - antes.getTime()) / MINUTO);
  if (minutos < 1) return "agora há pouco";
  if (minutos < 60) return HA.format(-minutos, "minute");
  if (minutos < 24 * 60) return HA.format(-Math.floor(minutos / 60), "hour");
  return formatarHaQuanto(diasEntre(antes, depois));
}

const tituloDoDia = (instante: Date, agora: Date): string => {
  const dias = diasEntre(instante, agora);
  const quando = formatarHaQuanto(dias);
  return dias < 2 ? quando.charAt(0).toUpperCase() + quando.slice(1) : formatarDia(diaDoBrasil(instante));
};

const momento = (instante: Date, agora: Date) => ({
  quando: formatarDataHora(instante),
  haQuanto: formatarTempoDecorrido(instante, agora),
});

const mostrarItem = (projetoId: string, item: ItemDoAviso, agora: Date): ItemNaTela => ({
  id: item.id,
  texto: semInverterDirecao(item.texto),
  codigo: item.codigo && semInverterDirecao(item.codigo),
  titulo: item.titulo && semInverterDirecao(item.titulo),
  detalhe: item.detalhe && { ...item.detalhe, texto: semInverterDirecao(item.detalhe.texto) },
  ...momento(item.ocorridoEm, agora),
  endereco: enderecoDoDestino(projetoId, item.destino),
});

const mostrarAviso = (projetoId: string, aviso: AvisoListado, agora: Date): AvisoNaTela => ({
  grupo: aviso.grupo,
  texto: semInverterDirecao(aviso.texto),
  lido: aviso.lido,
  ...momento(aviso.ocorridoEm, agora),
  itens: aviso.itens.map((item) => mostrarItem(projetoId, item, agora)),
});

/** Os avisos já vêm do mais novo ao mais antigo: um dia é um trecho seguido da página. */
function separarPorDia(projetoId: string, avisos: readonly AvisoListado[], agora: Date): DiaDeAvisos[] {
  const dias: { dia: string; titulo: string; avisos: AvisoNaTela[] }[] = [];
  for (const aviso of avisos) {
    const dia = diaDoBrasil(aviso.ocorridoEm);
    if (dias.at(-1)?.dia !== dia) dias.push({ dia, titulo: tituloDoDia(aviso.ocorridoEm, agora), avisos: [] });
    dias.at(-1)!.avisos.push(mostrarAviso(projetoId, aviso, agora));
  }
  return dias;
}

function descreverVazio(projetoId: string, { filtro, total, avisos, ultimoId }: AvisosListados): VazioDosAvisos | null {
  if (avisos.length > 0) return null;
  if (ultimoId === null) return { motivo: "NENHUM" };
  if (total === 0) return { motivo: "TODOS_LIDOS", verTodos: enderecoDosAvisos(projetoId, { filtro: "TODOS" }) };
  return { motivo: "PAGINA", primeira: enderecoDosAvisos(projetoId, { filtro }) };
}

export function montarTela({
  projetoId,
  listados,
  agora,
}: {
  readonly projetoId: string;
  readonly listados: AvisosListados;
  readonly agora: Date;
}): TelaDeAvisos {
  const { filtro, total, pagina, porPagina, avisos, naoLidos, ultimoId } = listados;
  const antes = (pagina - 1) * porPagina;
  const paginaExiste = pagina === 1 || antes < total;
  return {
    projetoId,
    abas: [
      {
        nome: `Não lidos (${naoLidos})`,
        endereco: enderecoDosAvisos(projetoId),
        atual: filtro === "NAO_LIDOS",
      },
      { nome: "Todos", endereco: enderecoDosAvisos(projetoId, { filtro: "TODOS" }), atual: filtro === "TODOS" },
    ],
    soNaoLidos: filtro === "NAO_LIDOS",
    dias: separarPorDia(projetoId, avisos, agora),
    vazio: descreverVazio(projetoId, listados),
    ultimoId,
    temNaoLidos: naoLidos > 0,
    paginas: {
      resumo:
        avisos.length > 0 && total > porPagina
          ? `${antes + 1} a ${antes + avisos.length} de ${total} avisos`
          : `${total} ${total === 1 ? "aviso" : "avisos"}`,
      anterior: pagina > 1 && paginaExiste ? enderecoDosAvisos(projetoId, { filtro, pagina: pagina - 1 }) : null,
      proxima: antes + porPagina < total ? enderecoDosAvisos(projetoId, { filtro, pagina: pagina + 1 }) : null,
    },
  };
}
