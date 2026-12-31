import { describe, expect, it } from "vitest";
import {
  descreverFormato,
  FORMATOS,
  FORMATOS_INICIAIS,
  formatoDaExtensao,
  lerFormatosAceitos,
  separarExtensao,
} from "./formato";

const formatoDe = (nome: string) => formatoDaExtensao(separarExtensao(nome).extensao ?? "");

describe("extensão e catálogo de formatos (C09)", () => {
  it.each([
    ["planta.pdf", "PDF"],
    ["planta.PDF", "PDF"],
    ["planta.Dwg", "DWG"],
    ["planta.dxf", "DXF"],
    ["modelo.IFC", "IFC"],
    ["modelo.rVt", "RVT"],
    ["memorial.docx", "DOCX"],
    ["memorial.DOC", "DOC"],
    ["quantitativos.Xlsx", "XLSX"],
    ["quantitativos.xls", "XLS"],
    ["  planta.pdf  ", "PDF"],
    ["planta.dwg.pdf", "PDF"],
  ])("%j é %s", (nome, formato) => {
    expect(formatoDe(nome)).toBe(formato);
  });

  it.each(["planta", "", ".", "planta.", "planta.exe", "memorial.docm", "quantitativos.xlsm", "planta.pdf.exe", "planta.pdfx", "R00.2", "planta.çpdf"])(
    "%j está fora do catálogo",
    (nome) => {
      expect(formatoDe(nome)).toBeNull();
    },
  );

  it("nome e extensão se separam sem perder nada", () => {
    expect(separarExtensao(" A.1.PDF ")).toEqual({ base: "A.1", extensao: "PDF" });
    expect(separarExtensao("R00.2")).toEqual({ base: "R00.2", extensao: null });
  });

  it("toda extensão do catálogo é única e volta ao seu formato", () => {
    for (const formato of FORMATOS) {
      expect(formatoDe(`planta.${descreverFormato(formato).extensao}`)).toBe(formato);
    }
    expect(new Set(FORMATOS.map((formato) => descreverFormato(formato).extensao)).size).toBe(FORMATOS.length);
  });

  it("nenhum tipo de conteúdo é executável pelo navegador", () => {
    for (const formato of FORMATOS) {
      expect(descreverFormato(formato).tipoDeConteudo).toMatch(/^(application\/(pdf|octet-stream)|image\/vnd\.d(wg|xf))$/);
    }
  });
});

describe("formatos aceitos pelo projeto (C09)", () => {
  it("começa com PDF, DWG, DXF, IFC, RVT, Word e Excel", () => {
    expect(FORMATOS_INICIAIS).toEqual(["PDF", "DWG", "DXF", "IFC", "RVT", "DOCX", "XLSX", "DOC", "XLS"]);
    expect(lerFormatosAceitos(FORMATOS_INICIAIS)).toEqual(FORMATOS_INICIAIS);
  });

  it("guarda sem repetidos e na ordem do catálogo", () => {
    expect(lerFormatosAceitos(["IFC", "PDF", "IFC"])).toEqual(["PDF", "IFC"]);
  });

  it.each([[[]], [["EXE"]], [["PDF", "EXE"]], [["pdf"]], [["toString"]]])("recusa %j", (valores) => {
    expect(() => lerFormatosAceitos(valores)).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "formatosAceitos" }),
    );
  });
});
