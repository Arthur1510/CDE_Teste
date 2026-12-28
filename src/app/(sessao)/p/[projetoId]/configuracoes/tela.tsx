import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { Abas } from "@/components/domain/Abas";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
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
      <div className="px-4 pt-4 pb-2 md:px-6 md:pt-6">
        <TituloDaPagina>Configurações</TituloDaPagina>
      </div>
      <Abas
        rotulo="Configurações"
        abas={aberto.abas.map((opcao) => ({
          nome: ABAS[opcao].nome,
          endereco: caminhoDaAba(aberto.projeto.id, opcao),
          atual: opcao === aba,
        }))}
      />
      {children}
    </MolduraDoProjeto>
  );
}
