import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CodigoDocumento } from "./CodigoDocumento";
import { RessalvaAviso } from "./RessalvaAviso";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "./RevisionStatusBadge";
import { VigenciaBadge } from "./VigenciaBadge";

const texto = (html: string) => html.replace(/<[^>]*>/g, "");

const ESTADOS = ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"] as const;

describe("estado e vigência nunca dependem só da cor", () => {
  it("cada estado tem ícone próprio e nome; o WIP se lê como “R02 em WIP”", () => {
    const etiquetas = ESTADOS.map((estado) => renderToStaticMarkup(<RevisionStatusBadge estado={estado} />));
    expect(etiquetas.map(texto)).toEqual(["WIP", "Compartilhado", "Publicado", "Arquivado"]);
    expect(new Set(etiquetas.map((html) => /<svg.*<\/svg>/.exec(html)?.[0])).size).toBe(4);
    const comRevisao = (["WIP", "COMPARTILHADO"] as const).map((estado) =>
      texto(renderToStaticMarkup(<RevisionStatusBadge estado={estado} rxx="R02" />)),
    );
    expect(comRevisao).toEqual(["R02 em WIP", "R02 Compartilhado"]);
  });

  it("o pedido pendente mantém o selo e acrescenta o relógio e o texto; devolvida e com ressalvas têm ícone e nome (F03)", () => {
    const [selo, pendente, deOutra] = [
      <RevisionStatusBadge key="1" estado="WIP" />,
      <RevisionStatusBadge key="2" estado="WIP" pendente />,
      <RevisionStatusBadge key="3" estado="WIP" rxx="R02" pendente />,
    ].map((elemento) => renderToStaticMarkup(elemento));
    expect([selo, pendente, deOutra].map(texto)).toEqual(["WIP", "WIP esperando decisão", "R02 esperando decisão"]);
    expect([selo, pendente].map((html) => html.match(/<svg/g)!.length)).toEqual([1, 2]);
    const [devolvida, comRessalvas] = [<EtiquetaDeDevolvida key="1" />, <RessalvaAviso key="2" />].map((elemento) =>
      renderToStaticMarkup(elemento),
    );
    expect([texto(devolvida), texto(comRessalvas)]).toEqual(["Devolvida", "Com ressalvas"]);
    for (const html of [devolvida, comRessalvas]) expect(html).toContain("<svg");
    expect(texto(renderToStaticMarkup(<RessalvaAviso texto="Conferir o shaft" />))).toBe("Com ressalvasConferir o shaft");
  });

  it("vigente e substituída são só texto; a substituída leva à atual", () => {
    const vigente = renderToStaticMarkup(<VigenciaBadge vigencia="VIGENTE" />);
    expect([texto(vigente), vigente.includes("<svg")]).toEqual(["Vigente", false]);
    const substituida = renderToStaticMarkup(
      <VigenciaBadge vigencia="SUBSTITUIDA" atual={{ rxx: "R03", endereco: "/x?doc=1" }} />,
    );
    expect(texto(substituida)).toBe("SubstituídaVer a atual, R03");
    expect(substituida).toContain('href="/x?doc=1"');
    expect(substituida).not.toContain("<svg");
    expect(texto(renderToStaticMarkup(<VigenciaBadge vigencia={null} />))).toBe("—");
  });

  it("o código cortado no início continua inteiro para quem passa o mouse", () => {
    expect(renderToStaticMarkup(<CodigoDocumento codigo="RIA-ARQ-EX-PL-F001" />)).toContain('title="RIA-ARQ-EX-PL-F001"');
  });
});
