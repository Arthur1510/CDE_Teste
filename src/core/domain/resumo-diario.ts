import { escaparHtml } from "./html";

/** Um fato do aviso. Sem motivo, ressalvas nem comentário: o e-mail sai do CDE, e isso se lê só nele. */
export interface ItemDoResumo {
  /** A frase dele sozinho. */
  readonly texto: string;
  /** Como `RIA-ARQ-EX-PL-F001-R02`. Nulo se não é de uma revisão. */
  readonly codigo: string | null;
  readonly titulo: string | null;
  /** Completo, com o do site. */
  readonly endereco: string;
}

export interface AvisoDoResumo {
  readonly texto: string;
  /** Ao menos um. */
  readonly itens: readonly ItemDoResumo[];
}

export interface ProjetoDoResumo {
  readonly codigo: string;
  readonly nome: string;
  /** Ao menos um. */
  readonly avisos: readonly AvisoDoResumo[];
  /** Os que não couberam em `avisos`. */
  readonly avisosAMais: number;
  /** O da página Avisos dele. */
  readonly endereco: string;
}

export const MAXIMO_DE_AVISOS_POR_PROJETO = 20;
/** Um lote pode ter centenas, e o Gmail corta a mensagem perto de 100 KB. */
export const MAXIMO_DE_ITENS_POR_AVISO = 5;

interface Linha {
  readonly texto: string;
  readonly titulo: string | null;
  readonly endereco: string;
  readonly itens: readonly Omit<Linha, "itens">[];
}

/** Sem os caracteres que mudam a direção do texto sem aparecer, como nas telas. */
const limpar = (texto: string): string => texto.replace(/\p{Bidi_Control}/gu, "\uFFFD");

const contar = (total: number, um: string, varios: string) => `${total} ${total === 1 ? um : varios}`;

/** O título do apontamento já está na frase. */
const tituloDe = ({ codigo, titulo }: ItemDoResumo) => (codigo === null || titulo === null ? null : limpar(titulo));

function lerAviso({ texto, itens }: AvisoDoResumo, enderecoDosAvisos: string): Linha {
  const [primeiro] = itens;
  // Vários comentários no mesmo apontamento levam ao mesmo lugar.
  if (itens.every(({ endereco }) => endereco === primeiro.endereco)) {
    return { texto: limpar(texto), titulo: tituloDe(primeiro), endereco: primeiro.endereco, itens: [] };
  }
  const aMais = itens.length - MAXIMO_DE_ITENS_POR_AVISO;
  return {
    texto: limpar(texto),
    titulo: null,
    endereco: enderecoDosAvisos,
    itens: [
      ...itens.slice(0, MAXIMO_DE_ITENS_POR_AVISO).map((item) => ({
        texto: limpar(item.codigo ?? item.texto),
        titulo: tituloDe(item),
        endereco: item.endereco,
      })),
      ...(aMais > 0 ? [{ texto: `e mais ${contar(aMais, "item", "itens")}`, titulo: null, endereco: enderecoDosAvisos }] : []),
    ],
  };
}

const lerProjeto = ({ codigo, nome, avisos, avisosAMais, endereco }: ProjetoDoResumo) => ({
  nome: limpar(`${codigo} · ${nome}`),
  linhas: [
    ...avisos.map((aviso) => lerAviso(aviso, endereco)),
    ...(avisosAMais > 0
      ? [{ texto: `e mais ${contar(avisosAMais, "aviso", "avisos")}`, titulo: null, endereco, itens: [] }]
      : []),
  ] satisfies Linha[],
});

const emTexto = ({ texto, titulo, endereco, itens }: Linha): string[] => [
  `- ${texto}`,
  ...(titulo === null ? [] : [`  ${titulo}`]),
  `  ${endereco}`,
  ...itens.flatMap((item) => emTexto({ ...item, itens: [] }).map((linha) => `  ${linha}`)),
];

const emHtml = ({ texto, titulo, endereco, itens }: Linha): string =>
  [
    `<li style="margin:0 0 12px"><a href="${escaparHtml(endereco)}">${escaparHtml(texto)}</a>`,
    titulo === null ? "" : `<br>${escaparHtml(titulo)}`,
    itens.length === 0
      ? ""
      : `<ul style="margin:8px 0 0;padding-left:20px">${itens.map((item) => emHtml({ ...item, itens: [] })).join("")}</ul>`,
    "</li>",
  ].join("");

/** O e-mail com os avisos novos de uma pessoa, em todos os projetos dela. */
export function escreverResumo({
  projetos,
  enderecoDoPerfil,
}: {
  /** Ao menos um. */
  readonly projetos: readonly ProjetoDoResumo[];
  readonly enderecoDoPerfil: string;
}): { readonly assunto: string; readonly texto: string; readonly html: string } {
  const total = projetos.reduce((soma, { avisos, avisosAMais }) => soma + avisos.length + avisosAMais, 0);
  // "Novos", e não "não lidos": os que já foram em outro resumo ficam de fora, e a conta não é a do sino.
  const novos = contar(total, "aviso novo", "avisos novos");
  const abertura = `Você tem ${novos} no CDE.`;
  const saida = "Você recebe este resumo uma vez por dia, quando há avisos novos. Para deixar de receber, abra Meu perfil:";
  const lidos = projetos.map(lerProjeto);
  return {
    assunto: `CDE: ${novos}`,
    texto: [
      abertura,
      ...lidos.map(({ nome, linhas }) => [nome, ...linhas.flatMap(emTexto)].join("\n")),
      `${saida}\n${enderecoDoPerfil}`,
    ].join("\n\n"),
    html: [
      '<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">',
      `<p>${abertura}</p>`,
      ...lidos.map(
        ({ nome, linhas }) =>
          `<h2 style="font-size:17px">${escaparHtml(nome)}</h2><ul style="padding-left:20px">${linhas.map(emHtml).join("")}</ul>`,
      ),
      `<p style="font-size:13px">${saida} <a href="${escaparHtml(enderecoDoPerfil)}">${escaparHtml(enderecoDoPerfil)}</a></p>`,
      "</body></html>",
    ].join("\n"),
  };
}
