import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CodigoDocumento } from "./CodigoDocumento";
import { RevisionStatusBadge } from "./RevisionStatusBadge";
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
