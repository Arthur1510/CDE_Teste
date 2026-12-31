import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import type { SituacaoDaSubmissao } from "@/core/domain/submissao";

export interface PedidoDeTeste {
  /** Sem a aprovada: toda revisão que saiu do `WIP` já nasce com ela. */
  readonly situacao: Exclude<SituacaoDaSubmissao, "APROVADA">;
  readonly oQueMudou?: string;
  /** Só na devolvida. */
  readonly motivo?: string;
}

export interface RevisaoDeTeste {
  readonly estado: EstadoDaRevisao;
  /** Os formatos que cada versão interna recebeu. */
  readonly versoes: readonly (readonly Formato[])[];
  readonly diasAtras: number;
  /** Só na que está em `WIP`. */
  readonly pedido?: PedidoDeTeste;
  /** Só na publicada. */
  readonly ressalvas?: string;
}

export interface DocumentoDeTeste {
  /** Os códigos do padrão inicial. */
  readonly disciplina: string;
  readonly fase: Fase;
  readonly tipo: string;
  readonly folha: string;
  /** Nulo: aparece como tipo e folha. */
  readonly titulo: string | null;
  /** As subpastas, da mais geral à que contém o documento. */
  readonly caminho?: readonly string[];
  /** A posição é o número: a primeira é a R00. */
  readonly revisoes: readonly RevisaoDeTeste[];
}

const revisao = (
  estado: EstadoDaRevisao,
  diasAtras: number,
  versoes: RevisaoDeTeste["versoes"] = [["PDF"]],
  outros: Pick<RevisaoDeTeste, "pedido" | "ressalvas"> = {},
): RevisaoDeTeste => ({ estado, diasAtras, versoes, ...outros });

/** Só combinações a que o fluxo do PRD chega. */
export const DOCUMENTOS_DE_TESTE: readonly DocumentoDeTeste[] = [
  {
    disciplina: "ARQ",
    fase: "ANTEPROJETO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo",
    revisoes: [revisao("ARQUIVADO", 90), revisao("PUBLICADO", 75)],
  },
  {
    disciplina: "ARQ",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo",
    revisoes: [revisao("COMPARTILHADO", 50, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo",
    caminho: ["Plantas"],
    revisoes: [
      revisao("ARQUIVADO", 30),
      revisao("PUBLICADO", 20, [["PDF", "DWG"]]),
      revisao("WIP", 2, [["PDF", "DWG"], ["PDF"]]),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F002",
    titulo: "Planta baixa do pavimento tipo",
    caminho: ["Plantas", "Pavimento tipo"],
    revisoes: [
      revisao("PUBLICADO", 18, [["PDF"]], {
        ressalvas: "Conferir na obra a posição dos shafts.\nO detalhe da escada sai na próxima revisão.",
      }),
      revisao("COMPARTILHADO", 6),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "CT",
    folha: "F001",
    titulo: null,
    revisoes: [revisao("WIP", 4, [["PDF"]], { pedido: { situacao: "CANCELADA" } })],
  },
  {
    disciplina: "EST",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Formas do térreo",
    revisoes: [revisao("PUBLICADO", 45)],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Formas do térreo",
    revisoes: [
      revisao("PUBLICADO", 15, [["PDF", "DWG"]]),
      revisao("WIP", 1, [["PDF"]], {
        pedido: { situacao: "PENDENTE", oQueMudou: "Vigas do eixo B com altura maior." },
      }),
    ],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "MO",
    folha: "F001",
    titulo: "Modelo da estrutura",
    revisoes: [revisao("COMPARTILHADO", 12, [["IFC", "RVT"]])],
  },
  {
    disciplina: "HID",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Água fria e quente do térreo",
    revisoes: [
      revisao("WIP", 3, [["PDF"], ["PDF"], ["PDF", "DWG"]], {
        pedido: { situacao: "DEVOLVIDA", motivo: "Falta a prumada do banheiro acessível.\nRever a cota do ralo." },
      }),
    ],
  },
  {
    disciplina: "ELE",
    fase: "ANTEPROJETO",
    tipo: "PL",
    folha: "F001",
    titulo: "Pontos de luz e tomadas",
    revisoes: [revisao("COMPARTILHADO", 60)],
  },
];

/** Uma página A3 deitada, com uma moldura e o texto, que precisa ser ASCII. */
function pdfComTexto(texto: string): Buffer {
  const desenho = `2 w 40 40 1111 762 re S BT /F1 32 Tf 80 720 Td (${texto.replace(/[\\()]/g, "\\$&")}) Tj ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1191 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${desenho.length} >>\nstream\n${desenho}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const posicoes = objetos.map((objeto, indice) => {
    const posicao = pdf.length;
    pdf += `${indice + 1} 0 obj\n${objeto}\nendobj\n`;
    return `${String(posicao).padStart(10, "0")} 00000 n \n`;
  });
  const inicioDaTabela = pdf.length;
  const total = objetos.length + 1;
  pdf += `xref\n0 ${total}\n0000000000 65535 f \n${posicoes.join("")}`;
  pdf += `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${inicioDaTabela}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/** Sempre o mesmo para os mesmos dados: o tamanho e o hash gravados são os dele. Só o PDF é um arquivo de verdade. */
export function conteudoDeTeste(nome: string, versaoInterna: number, formato: Formato): Buffer {
  const texto = `${nome} v${versaoInterna}`;
  return formato === "PDF" ? pdfComTexto(texto) : Buffer.from(`Arquivo de teste: ${texto}\n`);
}
