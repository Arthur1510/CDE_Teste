import { invalido } from "./erros";

/** Catálogo fechado: a coordenação só escolhe entre estes. DOCM e XLSM ficam de fora por levarem macros. */
export const FORMATOS = [
  "PDF",
  "DWG",
  "DXF",
  "IFC",
  "RVT",
  "RFA",
  "NWD",
  "NWC",
  "PLN",
  "SKP",
  "DGN",
  "DOCX",
  "XLSX",
  "DOC",
  "XLS",
] as const;
export type Formato = (typeof FORMATOS)[number];

export const FORMATOS_INICIAIS: readonly Formato[] = ["PDF", "DWG", "DXF", "IFC", "RVT", "DOCX", "XLSX", "DOC", "XLS"];

export interface DescricaoDoFormato {
  readonly valor: Formato;
  readonly nome: string;
  /** Em minúsculas e sem o ponto. */
  readonly extensao: string;
  readonly tipoDeConteudo: string;
}

/** O navegador só baixa este tipo, nunca tenta abrir. */
const BINARIO = "application/octet-stream";

const DESCRICOES: Readonly<Record<Formato, Omit<DescricaoDoFormato, "valor">>> = {
  PDF: { nome: "PDF", extensao: "pdf", tipoDeConteudo: "application/pdf" },
  DWG: { nome: "DWG (AutoCAD)", extensao: "dwg", tipoDeConteudo: "image/vnd.dwg" },
  DXF: { nome: "DXF (AutoCAD)", extensao: "dxf", tipoDeConteudo: "image/vnd.dxf" },
  IFC: { nome: "IFC (modelo aberto)", extensao: "ifc", tipoDeConteudo: BINARIO },
  RVT: { nome: "RVT (Revit)", extensao: "rvt", tipoDeConteudo: BINARIO },
  RFA: { nome: "RFA (família do Revit)", extensao: "rfa", tipoDeConteudo: BINARIO },
  NWD: { nome: "NWD (Navisworks)", extensao: "nwd", tipoDeConteudo: BINARIO },
  NWC: { nome: "NWC (Navisworks)", extensao: "nwc", tipoDeConteudo: BINARIO },
  PLN: { nome: "PLN (Archicad)", extensao: "pln", tipoDeConteudo: BINARIO },
  SKP: { nome: "SKP (SketchUp)", extensao: "skp", tipoDeConteudo: BINARIO },
  DGN: { nome: "DGN (MicroStation)", extensao: "dgn", tipoDeConteudo: BINARIO },
  DOCX: { nome: "DOCX (Word)", extensao: "docx", tipoDeConteudo: BINARIO },
  XLSX: { nome: "XLSX (Excel)", extensao: "xlsx", tipoDeConteudo: BINARIO },
  DOC: { nome: "DOC (Word antigo)", extensao: "doc", tipoDeConteudo: BINARIO },
  XLS: { nome: "XLS (Excel antigo)", extensao: "xls", tipoDeConteudo: BINARIO },
};

export const descreverFormato = (formato: Formato): DescricaoDoFormato => ({ valor: formato, ...DESCRICOES[formato] });

export const OPCOES_DE_FORMATO: readonly DescricaoDoFormato[] = FORMATOS.map(descreverFormato);

/** Só letras e números, com ao menos uma letra: em `R00.2`, o final é parte do nome. */
const EXTENSAO = /\.((?=[0-9]*[A-Za-z])[A-Za-z0-9]+)$/;

export function separarExtensao(nome: string): { readonly base: string; readonly extensao: string | null } {
  const aparado = nome.trim();
  const extensao = EXTENSAO.exec(aparado)?.[1] ?? null;
  return { base: aparado.replace(EXTENSAO, ""), extensao };
}

/** Não diferencia maiúsculas. Nulo se não estiver no catálogo. */
export const formatoDaExtensao = (extensao: string): Formato | null =>
  FORMATOS.find((formato) => DESCRICOES[formato].extensao === extensao.toLowerCase()) ?? null;

/** Sem repetidos e na ordem do catálogo, para que duas escolhas iguais sejam sempre a mesma lista. */
export function lerFormatosAceitos(valores: readonly string[], campo = "formatosAceitos"): Formato[] {
  if (valores.some((valor) => !FORMATOS.some((formato) => formato === valor))) {
    throw invalido("Escolha os formatos da lista.", campo);
  }
  if (valores.length === 0) throw invalido("Marque ao menos um formato.", campo);
  return FORMATOS.filter((formato) => valores.includes(formato));
}
