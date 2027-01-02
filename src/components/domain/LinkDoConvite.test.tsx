import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResultadoDoConvite, type ConviteEntregue } from "./LinkDoConvite";

const LINK = "https://cde.exemplo.com.br/convite/abc";
const mostrar = (emailEnviado: ConviteEntregue["emailEnviado"], link: string | null = LINK) =>
  renderToStaticMarkup(
    <ResultadoDoConvite email="ana@exemplo.com" link={link} validadeEmDias={7} emailEnviado={emailEnviado} />,
  );

describe("ResultadoDoConvite (C35, C38)", () => {
  it.each([
    [true, "E-mail enviado a ana@exemplo.com"],
    [false, "O e-mail não foi enviado. Copie este link e envie a ana@exemplo.com"],
    [null, "Envie este link a ana@exemplo.com"],
  ])("com o envio em %s, diz o que houve e mantém o link, a validade e o botão de copiar", (emailEnviado, titulo) => {
    const tela = mostrar(emailEnviado);
    expect(tela).toContain(`>${titulo}<`);
    for (const parte of [`value="${LINK}"`, "vale por 7 dias", "Copiar link"]) expect(tela).toContain(parte);
    expect(tela.includes("bg-status-wip-bg")).toBe(emailEnviado === false);
  });

  it.each([
    [true, ">Enviamos um e-mail para avisar. Não é preciso enviar um link.<"],
    [false, ">O e-mail de aviso não foi enviado: avise a pessoa. Não é preciso enviar um link.<"],
    [null, ">Não é preciso enviar um link.<"],
  ])("de quem entrou na hora, com o aviso em %s, não mostra link", (emailEnviado, texto) => {
    const tela = mostrar(emailEnviado, null);
    expect(tela).toContain(">ana@exemplo.com já tem conta e entrou no projeto<");
    expect(tela).toContain(texto);
    expect(tela).not.toMatch(/<input|Copiar/);
  });
});
