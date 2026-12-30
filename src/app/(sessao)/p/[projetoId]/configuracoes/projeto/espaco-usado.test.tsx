import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { usoDoEspaco } from "@/core/domain/envio";
import { EspacoUsado } from "./espaco-usado";

const GB = 1_000_000_000;
const mostrar = (emUso: number) =>
  renderToStaticMarkup(<EspacoUsado espaco={usoDoEspaco(emUso, { espacoTotal: 10 * GB })} />);

describe("espaço usado (C43)", () => {
  it("abaixo de 80%, mostra o total e o percentual, sem aviso", () => {
    const html = mostrar(3.8 * GB);
    expect(html).toMatch(/3,8 GB<\/span> de 10 GB \(38%\), somando todos os\s+projetos/);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="38"');
    expect(html).not.toContain("acabando");
  });

  it("em 80% exatos, avisa com ícone e texto", () => {
    const html = mostrar(8 * GB);
    expect(html).toContain("(80%)");
    expect(html).toMatch(/<svg.*O espaço está acabando: restam 2 GB/);
    expect(mostrar(8 * GB - 1)).not.toContain("acabando");
  });

  it("acima do limite, a barra para em 100%, e o texto diz o percentual real", () => {
    const html = mostrar(12 * GB);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("(120%)");
    expect(html).toContain("restam 0 B");
  });
});
