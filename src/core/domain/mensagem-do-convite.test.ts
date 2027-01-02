import { describe, expect, it } from "vitest";
import { escreverMensagemDoConvite, type EntradaNoProjeto } from "./mensagem-do-convite";
import { lerEmail } from "./usuario";

const SITE = "https://cde.exemplo.com.br";
const TOKEN = "t_-k".repeat(11);
const convidada: EntradaNoProjeto = {
  para: lerEmail("ana@exemplo.com"),
  projeto: { id: "id-do-projeto", codigo: "RIA", nome: "Residencial Ipê" },
  papel: "PROJETISTA",
  convite: { token: TOKEN, validoAte: new Date("2027-01-16T02:30:00Z") },
  porSiMesmo: false,
};
const incluida: EntradaNoProjeto = { ...convidada, papel: "OBRA", convite: null };

describe("escreverMensagemDoConvite", () => {
  it("o convite leva projeto, papel, validade no horário de Brasília e link, no texto e no HTML (C34)", () => {
    const { assunto, texto, html } = escreverMensagemDoConvite(convidada, SITE);
    expect(assunto).toBe("CDE: convite para o projeto Residencial Ipê");
    for (const corpo of [texto, html]) {
      expect(corpo).toContain("Residencial Ipê (RIA)");
      expect(corpo).toContain("O seu papel: Projetista.");
      expect(corpo).toMatch(/15\/01\/2027,? 23:30/);
      expect(corpo).toContain(`${SITE}/convite/${TOKEN}`);
    }
    expect(texto.split("\n")).toContain(`${SITE}/convite/${TOKEN}`);
    expect(html).toContain(`href="${SITE}/convite/${TOKEN}"`);
  });

  it("quem entrou direto é avisado da inclusão, com o link do projeto e sem convite (C34)", () => {
    const { assunto, texto, html } = escreverMensagemDoConvite(incluida, SITE);
    expect(assunto).toBe("CDE: você entrou no projeto Residencial Ipê");
    for (const corpo of [texto, html]) {
      expect(corpo).toContain("Residencial Ipê (RIA)");
      expect(corpo).toContain("O seu papel: Obra.");
      expect(corpo).toContain(`${SITE}/p/id-do-projeto/documentos`);
      expect(corpo).not.toMatch(/convi[td]/i);
    }
  });

  it("nome com HTML chega como texto, e como foi escrito na versão sem HTML (C36)", () => {
    const nome = `<a href="https://golpe.exemplo">Ipê</a> & 'cia'`;
    for (const entrada of [convidada, incluida]) {
      const { assunto, texto, html } = escreverMensagemDoConvite(
        { ...entrada, projeto: { ...entrada.projeto, nome } },
        SITE,
      );
      expect(assunto).toContain(nome);
      expect(texto).toContain(nome);
      expect(html).toContain("&lt;a href=&quot;https://golpe.exemplo&quot;&gt;Ipê&lt;/a&gt; &amp; &#39;cia&#39;");
      expect(html.match(/<a /g)).toHaveLength(1);
      expect(html).not.toContain('href="https://golpe');
    }
  });

  it("o nome não quebra a linha do assunto nem a do texto (C36)", () => {
    const projeto = { ...convidada.projeto, nome: "Ipê\r\nBcc: outra@exemplo.com\u2028fim" };
    const { assunto, texto } = escreverMensagemDoConvite({ ...convidada, projeto }, SITE);
    expect(assunto).toBe("CDE: convite para o projeto Ipê Bcc: outra@exemplo.com fim");
    expect(texto.split("\n")[0]).toContain("Ipê Bcc: outra@exemplo.com fim (RIA)");
  });
});
