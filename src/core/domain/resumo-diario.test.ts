import { describe, expect, it } from "vitest";
import {
  escreverResumo,
  MAXIMO_DE_ITENS_POR_AVISO,
  type AvisoDoResumo,
  type ItemDoResumo,
  type ProjetoDoResumo,
} from "./resumo-diario";

const SITE = "https://cde.exemplo.com";
const PERFIL = `${SITE}/perfil`;

const revisao = (folha: number, dados: Partial<ItemDoResumo> = {}): ItemDoResumo => ({
  texto: `RIA-F${folha}-R00 compartilhada por Rafael`,
  codigo: `RIA-F${folha}-R00`,
  titulo: `Planta ${folha}`,
  endereco: `${SITE}/p/1/documentos/${folha}?rev=R00`,
  ...dados,
});
const sozinho = (item: ItemDoResumo): AvisoDoResumo => ({ texto: item.texto, itens: [item] });
const projeto = (dados: Partial<ProjetoDoResumo> = {}): ProjetoDoResumo => ({
  codigo: "RIA",
  nome: "Residencial Ipê Amarelo",
  avisos: [sozinho(revisao(1))],
  avisosAMais: 0,
  endereco: `${SITE}/p/1/avisos`,
  ...dados,
});
const escrever = (...projetos: ProjetoDoResumo[]) => escreverResumo({ projetos, enderecoDoPerfil: PERFIL });
const ocorrencias = (texto: string, trecho: string) => texto.split(trecho).length - 1;

describe("resumo diário", () => {
  it("diz em texto o projeto, o aviso, o título e para onde ir", () => {
    const { assunto, texto } = escrever(projeto());
    expect(assunto).toBe("CDE: 1 aviso não lido");
    expect(texto).toBe(
      [
        "Você tem 1 aviso não lido no CDE.",
        "",
        "RIA · Residencial Ipê Amarelo",
        "- RIA-F1-R00 compartilhada por Rafael",
        "  Planta 1",
        `  ${SITE}/p/1/documentos/1?rev=R00`,
        "",
        "Você recebe este resumo uma vez por dia, quando há avisos novos. Para deixar de receber, abra Meu perfil:",
        PERFIL,
      ].join("\n"),
    );
  });

  it("o HTML traz os mesmos textos e links", () => {
    const { html } = escrever(projeto());
    for (const trecho of [
      "Você tem 1 aviso não lido no CDE.",
      "RIA · Residencial Ipê Amarelo",
      `<a href="${SITE}/p/1/documentos/1?rev=R00">RIA-F1-R00 compartilhada por Rafael</a><br>Planta 1`,
      `<a href="${PERFIL}">`,
    ]) {
      expect(html).toContain(trecho);
    }
  });

  it("separa os projetos e soma no assunto também os que não couberam", () => {
    const { assunto, texto, html } = escrever(
      projeto({ avisosAMais: 1 }),
      projeto({ codigo: "IPE", nome: "Outro", avisos: [sozinho(revisao(2)), sozinho(revisao(3))], avisosAMais: 2, endereco: `${SITE}/p/2/avisos` }),
    );
    expect(assunto).toBe("CDE: 6 avisos não lidos");
    expect(texto.indexOf("RIA · ")).toBeLessThan(texto.indexOf("IPE · Outro"));
    expect(texto).toContain(`- e mais 1 aviso\n  ${SITE}/p/1/avisos`);
    expect(texto).toContain(`- e mais 2 avisos\n  ${SITE}/p/2/avisos`);
    expect(html).toContain(`<a href="${SITE}/p/2/avisos">e mais 2 avisos</a>`);
  });

  it("em um grupo, leva a cada item, até o limite, e o resto à página Avisos", () => {
    const itens = Array.from({ length: MAXIMO_DE_ITENS_POR_AVISO + 7 }, (_, indice) => revisao(indice + 1));
    const { assunto, texto, html } = escrever(projeto({ avisos: [{ texto: "12 revisões compartilhadas por Rafael", itens }] }));
    expect(assunto).toBe("CDE: 1 aviso não lido");
    expect(texto).toContain(`- 12 revisões compartilhadas por Rafael\n  ${SITE}/p/1/avisos\n  - RIA-F1-R00\n    Planta 1\n`);
    expect(texto).toContain(`  - RIA-F5-R00`);
    expect(texto).not.toContain("RIA-F6-R00");
    expect(texto).toContain(`  - e mais 7 itens\n    ${SITE}/p/1/avisos`);
    expect(ocorrencias(html, "<li")).toBe(1 + MAXIMO_DE_ITENS_POR_AVISO + 1);
    expect(escrever(projeto({ avisos: [{ texto: "5", itens: itens.slice(0, 5) }] })).texto).not.toContain("e mais");
  });

  it("vários fatos do mesmo apontamento são um link só, sem repetir o título", () => {
    const endereco = `${SITE}/p/1/apontamentos?a=9`;
    const item = { texto: "Ana comentou no apontamento “Cota”", codigo: null, titulo: "Cota", endereco };
    const { texto } = escrever(projeto({ avisos: [{ texto: "3 comentários no apontamento “Cota”, de Ana", itens: [item, item, item] }] }));
    expect(texto).toContain(`- 3 comentários no apontamento “Cota”, de Ana\n  ${endereco}\n\n`);
    expect(ocorrencias(texto, endereco)).toBe(1);
  });

  it("nada do que as pessoas escreveram vira marcação nem muda a direção do texto", () => {
    const hostil = `<img src=x onerror="a()"> & 'b' \u202Efdp`;
    const { texto, html } = escrever(
      projeto({
        codigo: hostil,
        nome: hostil,
        avisos: [
          sozinho(revisao(1, { texto: hostil, titulo: hostil, endereco: `${SITE}/p?a=1&b="<i>` })),
          { texto: hostil, itens: [revisao(2, { codigo: hostil, titulo: hostil }), revisao(3, { codigo: null, texto: hostil })] },
        ],
      }),
    );
    expect(html).not.toMatch(/<img|<i>|onerror="/);
    expect(html).toContain("&lt;img src=x onerror=&quot;a()&quot;&gt; &amp; &#39;b&#39; \uFFFDfdp");
    expect(html).toContain(`href="${SITE}/p?a=1&amp;b=&quot;&lt;i&gt;"`);
    expect(html + texto).not.toContain("\u202E");
    expect(texto).toContain(`<img src=x onerror="a()"> & 'b' \uFFFDfdp`);
  });
});
