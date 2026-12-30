import { expect, it } from "vitest";
import { avisoDaFalha, avisoDaRecusa } from "./falha-da-prancha";

it("só oferece tentar de novo quando isso pode mudar o resultado (C67)", () => {
  expect(avisoDaFalha("ARQUIVO_INVALIDO")).toMatchObject({ mensagem: expect.stringContaining("corrompido"), podeRepetir: false });
  expect(avisoDaFalha("COM_SENHA")).toMatchObject({ mensagem: expect.stringContaining("senha"), podeRepetir: false });
  expect(avisoDaFalha("TRANSFERENCIA").podeRepetir).toBe(true);
  expect(avisoDaFalha("DESENHO").podeRepetir).toBe(true);
});

it("se nem o leitor carregou, o motivo é a conexão", () => {
  expect(avisoDaFalha()).toEqual(avisoDaFalha("TRANSFERENCIA"));
});

it("uma recusa do servidor só pode ser repetida quando o motivo é passageiro", () => {
  const mensagem = "Do servidor.";
  expect(avisoDaRecusa({ codigo: "CONFLITO", mensagem })).toEqual({ mensagem, podeRepetir: true });
  expect(avisoDaRecusa({ codigo: "INVALIDO", mensagem })).toEqual({ mensagem, podeRepetir: false });
  expect(avisoDaRecusa({ codigo: "NEGADO", mensagem })).toEqual({ mensagem, podeRepetir: false });
  expect(avisoDaRecusa({ codigo: "NAO_ENCONTRADO", mensagem })).toMatchObject({
    mensagem: expect.stringContaining("não tem mais acesso"),
    podeRepetir: false,
  });
  expect(avisoDaRecusa({ codigo: "NAO_AUTENTICADO", mensagem })).toMatchObject({
    mensagem: expect.stringContaining("Entre de novo"),
    podeRepetir: false,
  });
});
