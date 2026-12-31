import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvisoDeFalha, DataTable, DataTableCarregando, PaginasDaTabela, type Coluna } from "./DataTable";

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

describe("com seleção", () => {
  const comSelecao = (marcadas: readonly string[]) =>
    renderToStaticMarkup(
      <DataTable
        rotulo="Nomes"
        colunas={COLUNAS}
        itens={["Ana", "Bruno"]}
        chave={(nome) => nome}
        selecao={{ marcadas: new Set(marcadas), aoMudar: () => undefined, rotulo: (nome) => `Selecionar ${nome}` }}
        vazio={null}
      />,
    );

  it("cada linha tem uma caixa com o nome do item, e o cabeçalho, a de todas", () => {
    const html = comSelecao(["Bruno"]);
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-label="Selecionar Bruno"[^>]* checked=""/);
    expect(html).not.toMatch(/aria-label="Selecionar Ana"[^>]* checked=""/);
    expect(html).not.toMatch(/aria-label="Selecionar todos desta página"[^>]* checked=""/);
  });

  it("a de todas só fica marcada com todas marcadas", () => {
    expect(comSelecao(["Ana", "Bruno"])).toMatch(/aria-label="Selecionar todos desta página"[^>]* checked=""/);
  });

  it("sem ela, a tabela não tem caixas", () => {
    expect(tabela(["Ana"])).not.toContain("checkbox");
  });
});

describe("quando quem ordena e pagina é o servidor", () => {
  const comOrdem = (direcao: "ascending" | "descending" | null) =>
    renderToStaticMarkup(
      <DataTable
        rotulo="Nomes"
        colunas={[{ titulo: "Nome", celula: (nome: string) => nome, ordemNoServidor: { direcao, endereco: "/x?ordem=NOME" } }]}
        itens={["Bruno", "Ana"]}
        chave={(nome) => nome}
        vazio={null}
      />,
    );

  it("o cabeçalho é um link, com a direção atual, e as linhas ficam na ordem recebida", () => {
    const html = comOrdem("descending");
    expect(html).toContain('href="/x?ordem=NOME"');
    expect(html).toContain('aria-sort="descending"');
    expect(html).not.toContain("<button");
    expect(html.indexOf("Bruno")).toBeLessThan(html.indexOf("Ana"));
    expect(comOrdem(null)).not.toContain("aria-sort");
  });

  it("o rodapé só oferece as páginas que existem", () => {
    const paginas = (anterior: string | null, proxima: string | null) =>
      renderToStaticMarkup(<PaginasDaTabela resumo="51 a 60 de 60 documentos" anterior={anterior} proxima={proxima} />);
    expect(paginas(null, null)).not.toContain("<nav");
    expect(paginas("/a", null)).toContain("Anterior");
    expect(paginas("/a", null)).not.toContain("Próxima");
    expect(paginas(null, "/b")).toContain("51 a 60 de 60 documentos");
  });
});
