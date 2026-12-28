import type { Metadata } from "next";
import Link from "next/link";
import { cache, type ReactNode } from "react";
import type { AbaDeConfiguracoes } from "@/core/domain/menu";
import { abrirProjeto, type ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";

const ABAS: Readonly<Record<AbaDeConfiguracoes, { nome: string; caminho: string }>> = {
  PROJETO: { nome: "Projeto", caminho: "projeto" },
  DISCIPLINAS: { nome: "Disciplinas", caminho: "disciplinas" },
  EQUIPES: { nome: "Equipes", caminho: "equipes" },
  MEMBROS: { nome: "Membros", caminho: "membros" },
  PERMISSOES: { nome: "Permissões", caminho: "permissoes" },
  NOMENCLATURA: { nome: "Nomenclatura", caminho: "nomenclatura" },
  PASTAS: { nome: "Pastas", caminho: "pastas" },
};

export const caminhoDaAba = (projetoId: string, aba: AbaDeConfiguracoes) =>
  `/p/${projetoId}/configuracoes/${ABAS[aba].caminho}`;

/**
 * Uma vez por requisição, para o título e para a página. Chame antes de desenhar qualquer coisa: com o envio
 * já iniciado, o 404 sairia com status 200.
 */
export const abrirAba = cache(
  (projetoId: string, aba: AbaDeConfiguracoes): Promise<ProjetoAberto> =>
    carregarPagina(caminhoDaAba(projetoId, aba), (sessao) => abrirProjeto(sessao, { projetoId, tela: aba })),
);

/** Depende do acesso: um título fixo apareceria também na tela "Não encontrado". */
export const tituloDaAba =
  (aba: AbaDeConfiguracoes) =>
  async ({ params }: { params: Promise<{ projetoId: string }> }): Promise<Metadata> => {
    await abrirAba((await params).projetoId, aba);
    return { title: `${ABAS[aba].nome} · CDE` };
  };

export function TelaDeConfiguracoes({
  aberto,
  aba,
  children,
}: {
  aberto: ProjetoAberto;
  aba: AbaDeConfiguracoes;
  children: ReactNode;
}) {
  return (
    <MolduraDoProjeto aberto={aberto} tela="CONFIGURACOES">
      <h1 className="px-4 pt-4 text-lg font-semibold md:px-6">Configurações</h1>
      <nav aria-label="Configurações" className="flex shrink-0 gap-1 overflow-x-auto border-b px-1 pt-1 md:px-3">
        {aberto.abas.map((opcao) => (
          <Link
            key={opcao}
            href={caminhoDaAba(aberto.projeto.id, opcao)}
            aria-current={opcao === aba ? "page" : undefined}
            className="flex h-11 items-center px-3 font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-primary aria-[current=page]:shadow-[inset_0_-2px_0_var(--primary)] md:h-9"
          >
            {ABAS[opcao].nome}
          </Link>
        ))}
      </nav>
      {children}
    </MolduraDoProjeto>
  );
}
