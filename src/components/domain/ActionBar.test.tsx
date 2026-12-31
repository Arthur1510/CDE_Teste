import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActionBar, type AcaoDaBarra } from "./ActionBar";

const ESPERA = "A R01 espera a decisão da coordenação.";
const OUTRA_EQUIPE = "Só a equipe dona move.";
const acao = (rotulo: string, motivoDoBloqueio: string | null = null): AcaoDaBarra => ({
  rotulo,
  estado: { permitida: true, motivoDoBloqueio },
  aoAcionar: () => undefined,
});
const desenhar = (acoes: readonly AcaoDaBarra[], motivoSobOBotao = false) =>
  renderToStaticMarkup(<ActionBar acoes={acoes} motivoSobOBotao={motivoSobOBotao} />);

/** O texto de cada motivo, como se lê na tela. */
const motivosDe = (html: string) => [...html.matchAll(/<p[^>]*>(.*?)<\/p>/g)].map(([, dentro]) => dentro!.replace(/<[^>]+>/g, ""));
/** O que o leitor de tela diz depois do nome do botão. */
const descricaoDe = (html: string, rotulo: string) => {
  const botao = [...html.matchAll(/<button[^>]*>[^<]*<\/button>/g)].find(([inteiro]) => inteiro.includes(`>${rotulo}<`))![0];
  const id = /aria-describedby="([^"]+)"/.exec(botao)?.[1];
  return id && html.split(`id="${id}">`)[1]!.split("<")[0];
};

describe("o motivo do bloqueio", () => {
  it("sozinho, não repete o nome da ação", () => {
    expect(motivosDe(desenhar([acao("Cancelar pedido"), acao("Enviar arquivo", ESPERA)]))).toEqual([ESPERA]);
  });

  it("com mais de um, cada um começa pela ação de que fala, e só o motivo descreve o botão", () => {
    for (const sobOBotao of [false, true]) {
      const html = desenhar([acao("Cancelar pedido"), acao("Enviar arquivo", ESPERA), acao("Mover", OUTRA_EQUIPE)], sobOBotao);
      expect(motivosDe(html)).toEqual([`Enviar arquivo: ${ESPERA}`, `Mover: ${OUTRA_EQUIPE}`]);
      expect(descricaoDe(html, "Enviar arquivo")).toBe(ESPERA);
      expect(descricaoDe(html, "Mover")).toBe(OUTRA_EQUIPE);
      expect(descricaoDe(html, "Cancelar pedido")).toBeUndefined();
    }
  });

  it("o mesmo para duas ações aparece uma vez, com o nome das duas", () => {
    for (const sobOBotao of [false, true]) {
      const html = desenhar([acao("Enviar arquivo", ESPERA), acao("Retomar", ESPERA), acao("Mover", OUTRA_EQUIPE)], sobOBotao);
      expect(motivosDe(html)).toEqual([`Enviar arquivo e Retomar: ${ESPERA}`, `Mover: ${OUTRA_EQUIPE}`]);
      expect(descricaoDe(html, "Retomar")).toBe(ESPERA);
    }
  });
});
