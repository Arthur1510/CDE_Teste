import { describe, expect, it } from "vitest";
import { lerDefinicao, PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { conciliarComSalva, definicaoDoRascunho, novaChave, rascunhar, type CampoNaTela, type Rascunho } from "./rascunho";

const novoExtra = (nome: string): CampoNaTela => ({ chave: novaChave(), tipo: "EXTRA", nome, codigos: "A", codigo: "" });
const idPeloNome = ({ campos }: Rascunho) =>
  Object.fromEntries(campos.flatMap(({ tipo, id, nome }) => (tipo === "EXTRA" ? [[nome, id]] : [])));

describe("rascunho mantido depois de salvar (C48)", () => {
  const [bloco, zona] = [novoExtra("Bloco"), novoExtra("Zona")];
  const inicial = rascunhar(PADRAO_INICIAL);
  const enviado = { ...inicial, campos: [bloco, ...inicial.campos, zona] };
  const salvo = { enviados: enviado.campos, salva: lerDefinicao(definicaoDoRascunho(enviado)) };

  it("os campos novos recebem o id, mesmo renomeados ou movidos durante o salvamento, e o resto não muda", () => {
    const naTela: Rascunho = { ...enviado, separador: "_", campos: [zona, ...inicial.campos, { ...bloco, nome: "Torre" }] };
    const depois = conciliarComSalva(naTela, salvo);
    expect(idPeloNome(depois)).toEqual({ Zona: "zona", Torre: "bloco" });
    expect(depois).toMatchObject(naTela);
  });

  it("o que substituiu um campo removido durante o salvamento não herda o id dele", () => {
    const depois = conciliarComSalva({ ...enviado, campos: [...inicial.campos, zona, novoExtra("Setor")] }, salvo);
    expect(idPeloNome(depois)).toEqual({ Zona: "zona", Setor: undefined });
  });

  it("o id vai e volta entre a definição salva e o rascunho", () => {
    expect(definicaoDoRascunho(rascunhar(salvo.salva))).toEqual(salvo.salva);
  });
});

describe("lista de tipos depois de salvar sem o campo (C55)", () => {
  const inicial = rascunhar(PADRAO_INICIAL);
  const editado: Rascunho = { ...inicial, tipos: [...inicial.tipos, { chave: novaChave(), codigo: "NOVO", nome: "Novo" }] };
  const semTipo: Rascunho = { ...editado, campos: inicial.campos.filter(({ tipo }) => tipo !== "TIPO") };
  const salvo = { enviados: semTipo.campos, salva: lerDefinicao(definicaoDoRascunho(semTipo), [PADRAO_INICIAL]) };

  it("volta à que o servidor guardou, para a tela não mostrar um tipo que não foi salvo", () => {
    expect(conciliarComSalva(semTipo, salvo).tipos).toEqual(inicial.tipos);
  });

  it("mantém a da tela se o campo voltou durante o salvamento, porque ela já pode estar sendo editada", () => {
    expect(conciliarComSalva(editado, salvo).tipos).toEqual(editado.tipos);
  });
});
