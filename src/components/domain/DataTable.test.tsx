import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvisoDeFalha, DataTable, DataTableCarregando, type Coluna } from "./DataTable";

const COLUNAS: readonly Coluna<string>[] = [{ titulo: "Nome", celula: (nome) => nome, ordenarPor: (nome) => nome }];
const tabela = (itens: readonly string[], selecionado?: string) =>
  renderToStaticMarkup(
    <DataTable
      rotulo="Nomes"
      colunas={COLUNAS}
      itens={itens}
      chave={(nome) => nome}
      selecionado={selecionado}
      vazio={<p>Ainda não há nomes</p>}
    />,
  );

describe("os quatro estados da tabela", () => {
  it("com dados, mostra uma linha por item e marca a selecionada", () => {
    const html = tabela(["Ana", "Bruno"], "Bruno");
    expect(html.match(/<td/g)).toHaveLength(2);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("sem dados, mostra só a orientação", () => {
    expect(tabela([])).toBe("<p>Ainda não há nomes</p>");
  });

  it("carregando, avisa quem usa leitor de tela e mantém o cabeçalho", () => {
    const html = renderToStaticMarkup(<DataTableCarregando colunas={["Nome", "Papel"]} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Papel");
    expect(html.match(/data-slot="skeleton"/g)).toHaveLength(10);
  });

  it("com falha, diz o que houve e permite tentar de novo", () => {
    const html = renderToStaticMarkup(<AvisoDeFalha tentarDeNovo={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Tentar de novo");
  });
});
