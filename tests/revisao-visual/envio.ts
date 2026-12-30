import { expect, type Page, type Route } from "@playwright/test";
import type { ArquivoConfirmado } from "@/core/use-cases/confirmar-envio";
import { arquivo, enviarProntos, escolher, resumo } from "../e2e/apoio/envio";

type RespostaDoEnvio = "SEGURAR" | "CAIR" | "CHEGAR";

const ENDERECO = "http://localhost/pendentes/simulado";
const CONFIRMADO: ArquivoConfirmado = {
  documentoId: "simulado",
  arquivoId: "simulado",
  codigo: "simulado",
  numero: 0,
  versaoInterna: 1,
  formato: "PDF",
};

/** A conferência é a verdadeira. Do início do envio em diante, nada chega ao servidor: a captura não grava dados. */
async function simularEnvios(page: Page, respostas: readonly RespostaDoEnvio[]) {
  let molde = "";
  let transferencias = 0;
  const responder = (rota: Route, dados: unknown) =>
    rota.fulfill({
      contentType: "text/x-component",
      body: `${molde.split("\n", 1)[0]}\n1:${JSON.stringify({ ok: true, dados })}\n`,
    });
  await page.route("**/enviar", async (rota) => {
    const corpo = rota.request().method() === "POST" ? (rota.request().postData() ?? "") : null;
    if (corpo === null) return rota.continue();
    if (corpo.includes('"sha256"')) return responder(rota, { envioId: "simulado", url: ENDERECO, cabecalhos: {} });
    if (corpo.includes('"envioId"')) return responder(rota, CONFIRMADO);
    const resposta = await rota.fetch();
    molde = await resposta.text();
    await rota.fulfill({ response: resposta });
  });
  await page.route(ENDERECO, async (rota) => {
    const resposta = respostas[transferencias++] ?? "SEGURAR";
    if (resposta === "CAIR") await rota.abort();
    if (resposta === "CHEGAR") await rota.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" } });
  });
}

const nomes = (...finais: string[]) => finais.map((final) => arquivo(`RIA-ARQ-${final}`));

export async function conferirNomes(page: Page) {
  await escolher(
    page,
    ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F008-R00.dwg"),
    arquivo("RIA-ARQT-EX-CO-F002-R00.pdf"),
    ...nomes("EXE-PL-F009-R00.pdf", "EX-PL-F001-R07.pdf"),
    arquivo("planta final do térreo com ajustes da reunião de terça.pdf"),
    ...nomes("EX-PL-F010-R00.exe", "EX-CO-F011-R00.pdf"),
  );
  await expect(resumo(page)).toContainText("com problema");
}

export async function pararNoMeioDoEnvio(page: Page) {
  await simularEnvios(page, ["CHEGAR", "CAIR"]);
  await escolher(
    page,
    ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F009-R00.pdf", "EX-PL-F010-R00.pdf", "EX-PL-F011-R00.pdf"),
    ...nomes("EX-PL-F012-R00.pdf", "EX-PL-F013-R00.pdf", "EX-PL-F014-R00.pdf"),
  );
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("5 em envio, 1 não enviado, 1 enviado");
  await expect(page.getByRole("progressbar")).toHaveCount(3);
}

export async function concluirEnvio(page: Page) {
  await simularEnvios(page, ["CHEGAR", "CHEGAR"]);
  await escolher(page, ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F008-R00.dwg"));
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("2 enviados");
  await expect(page.getByText("2 arquivos enviados")).toBeVisible();
}
