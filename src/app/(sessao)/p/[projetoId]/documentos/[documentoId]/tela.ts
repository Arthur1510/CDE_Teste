import type { FaseComPrancha } from "@/components/domain/FasesDaPrancha";
import type { RevisaoNoHistorico } from "@/components/domain/HistoricoRevisoes";
import { formatarDataHora } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { revisaoExibida, type EstadoDaRevisao, type Vigencia } from "@/core/domain/documento";
import { descreverFormato } from "@/core/domain/formato";
import { abrirVersao, type DocumentoDaPessoa, type FaseDaPrancha, type RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type {
  AcessoAoArquivo,
  EnvioNoHistorico,
  FatoDoDocumento,
  HistoricoDoDocumento,
  MudancaDeLugar,
} from "@/core/use-cases/obter-historico";
import { enderecoDasFases, enderecoDoDocumento, enderecoDosDocumentos, type EstadoDaTela } from "../endereco";
import { mostrarRevisao, type ArquivoNoInspetor } from "../tela";

/*
 * Tudo o que está aqui chega ao navegador. O que a pessoa não vê não pode ir nem como campo nulo: o nome dele já diria
 * que existe algo além.
 */

export interface ArquivoNaPagina extends ArquivoNoInspetor {
  /** Como "IFC (modelo aberto)". */
  readonly nomeDoFormato: string;
}

export interface FatoNaTela {
  readonly quem: string;
  readonly oQue: string;
  /** Como `R02 v2`, ao fim da frase. Ausente se o fato não é de um arquivo. */
  readonly versao?: string;
  readonly quando: string;
}

export interface TelaDoDocumento {
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  /** Se a aberta foi substituída. */
  readonly atual: { readonly rxx: string; readonly endereco: string } | null;
  readonly enderecoDaPasta: string;
  /** O de Documentos, na pasta dele e com o formulário aberto. Ausente para quem não o move. */
  readonly enderecoDeMover?: string;
  readonly enderecoDasFases: string;
  readonly fases: readonly FaseComPrancha[];
  /** Os da revisão aberta. */
  readonly arquivos: readonly ArquivoNaPagina[];
  /** Nulo se a revisão aberta não tem PDF. */
  readonly pdf: ArquivoNaPagina | null;
  readonly revisoes: readonly RevisaoNoHistorico<ArquivoNoInspetor>[];
  readonly eventos: readonly FatoNaTela[];
  /** Ausente para quem não é da coordenação. */
  readonly acessos?: { readonly resumo: string; readonly recentes: readonly FatoNaTela[] };
}

const mostrarArquivos = (revisao: RevisaoAberta): ArquivoNaPagina[] =>
  mostrarRevisao(revisao).arquivos.map((arquivo, indice) => ({
    ...arquivo,
    nomeDoFormato: descreverFormato(revisao.arquivos[indice].formato).nome,
  }));

function mostrarNoHistorico(revisao: RevisaoAberta, aberta: RevisaoAberta, endereco: string): RevisaoNoHistorico<ArquivoNoInspetor> {
  const { versoesInternas } = revisao;
  const comum = { ...mostrarRevisao(revisao), endereco, aberta: revisao === aberta };
  if (!versoesInternas || versoesInternas.length < 2) return comum;
  return {
    ...comum,
    versoes: {
      atual: `v${versoesInternas.find(({ atual }) => atual)!.numero}`,
      anteriores: versoesInternas
        .filter(({ atual }) => !atual)
        .map(({ numero, arquivos }) => ({
          nome: `v${numero}`,
          // A versão nasce com o seu primeiro arquivo; os herdados são mais antigos.
          data: formatarDataHora(new Date(Math.max(...arquivos.map(({ criadoEm }) => criadoEm.getTime())))),
          arquivos: mostrarRevisao({ ...revisao, arquivos }).arquivos,
        })),
    },
  };
}

/** A lista não mostra documentos só com arquivadas em "Todos": para eles, a pasta é a de Arquivado. */
function enderecoDaPasta(
  projetoId: string,
  { disciplina, fase, pastaId, revisoes }: DocumentoDaPessoa,
  aberto: Pick<EstadoDaTela, "documentoId" | "painel"> = {},
): string {
  const estado = revisaoExibida(revisoes) ? undefined : "ARQUIVADO";
  return enderecoDosDocumentos(projetoId, {
    ...aberto,
    lugar: { estado, disciplinaId: disciplina.id, fase: fase.valor, ...(pastaId && { pastaId }) },
  });
}

/** A mesma que a página da outra fase abre. */
const mostrarFase = (projetoId: string, { fase, atual, documento }: FaseDaPrancha): FaseComPrancha[] => {
  if (!documento) return [];
  const { rxx, estado } = revisaoExibida(documento.revisoes) ?? documento.revisoes[0];
  return [
    { nome: fase.nome, atual, revisao: { rxx, estado }, endereco: enderecoDoDocumento(projetoId, documento.documentoId) },
  ];
};

const descreverVersao = ({ rxx, versaoInterna }: EnvioNoHistorico | AcessoAoArquivo) =>
  versaoInterna === null ? rxx : `${rxx} v${versaoInterna}`;

function descreverMudanca({ de, para }: MudancaDeLugar): string {
  const [origem, destino] = [de, para].map((nome) => nome && `“${semInverterDirecao(nome)}”`);
  if (origem && destino) return `moveu o documento de ${origem} para ${destino}`;
  if (destino) return `moveu o documento para ${destino}`;
  if (origem) return `moveu o documento, que estava em ${origem}`;
  return "moveu o documento de lugar";
}

const VERBOS = { ARQUIVO_ENVIADO: "enviou", ARQUIVO_BAIXADO: "baixou", PRANCHA_ABERTA: "abriu" } as const;

function descreverFato(fato: FatoDoDocumento | AcessoAoArquivo): Pick<FatoNaTela, "oQue" | "versao"> {
  switch (fato.tipo) {
    case "DOCUMENTO_MOVIDO":
      return { oQue: descreverMudanca(fato) };
    case "REVISAO_ARQUIVADA":
      return { oQue: `enviou a ${fato.substituidaPor} e arquivou a`, versao: fato.rxx };
    case "REVISAO_RETOMADA":
      return { oQue: `${fato.arquivada ? `arquivou a ${fato.arquivada} e ` : ""}retomou a`, versao: fato.rxx };
    default:
      return { oQue: `${VERBOS[fato.tipo]} o ${fato.formato} da`, versao: descreverVersao(fato) };
  }
}

const mostrarFato = (fato: FatoDoDocumento | AcessoAoArquivo): FatoNaTela => ({
  quem: semInverterDirecao(fato.quem),
  ...descreverFato(fato),
  quando: formatarDataHora(fato.quando),
});

function resumirAcessos({ total, recentes }: NonNullable<HistoricoDoDocumento["acessos"]>): string {
  if (total === 0) return "Ninguém abriu nem baixou ainda.";
  return total > recentes.length ? `Os ${recentes.length} mais recentes, de ${total}.` : `${total} no total.`;
}

/** Nula se `rxx`, o da URL, não existe para esta pessoa. Vazio, abre a revisão que vale hoje. */
export function montarPagina({
  projetoId,
  documento,
  historico: { eventos, acessos },
  rxx,
}: {
  readonly projetoId: string;
  readonly documento: DocumentoDaPessoa;
  readonly historico: HistoricoDoDocumento;
  readonly rxx: string;
}): TelaDoDocumento | null {
  const { documentoId, revisoes } = documento;
  const aberta = abrirVersao(documento, { rxx })?.revisao;
  if (!aberta) return null;

  const vigente = aberta.vigencia === "SUBSTITUIDA" && revisoes.find(({ vigencia }) => vigencia === "VIGENTE");
  const arquivos = mostrarArquivos(aberta);
  return {
    codigo: semInverterDirecao(aberta.codigo),
    titulo: semInverterDirecao(aberta.titulo),
    rxx: aberta.rxx,
    estado: aberta.estado,
    vigencia: aberta.vigencia,
    atual: vigente ? { rxx: vigente.rxx, endereco: enderecoDoDocumento(projetoId, documentoId) } : null,
    enderecoDaPasta: enderecoDaPasta(projetoId, documento),
    ...(documento.allowedActions.mover.permitida && {
      enderecoDeMover: enderecoDaPasta(projetoId, documento, { documentoId, painel: "mover" }),
    }),
    enderecoDasFases: enderecoDasFases(projetoId, documentoId),
    fases: documento.fases.flatMap((fase) => mostrarFase(projetoId, fase)),
    arquivos,
    pdf: arquivos.find(({ formato }) => formato === "PDF") ?? null,
    revisoes: revisoes.map((revisao) =>
      mostrarNoHistorico(revisao, aberta, enderecoDoDocumento(projetoId, documentoId, { rxx: revisao.rxx })),
    ),
    eventos: eventos.map(mostrarFato),
    ...(acessos && { acessos: { resumo: resumirAcessos(acessos), recentes: acessos.recentes.map(mostrarFato) } }),
  };
}
