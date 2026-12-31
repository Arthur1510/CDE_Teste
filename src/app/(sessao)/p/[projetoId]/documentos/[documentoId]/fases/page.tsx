import type { Metadata } from "next";
import { cache } from "react";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { carregarPagina } from "../../../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../../../moldura";
import { enderecoDasFases } from "../../endereco";
import { FasesEEstados } from "./fases";
import { montarFases } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/documentos/[documentoId]/fases">;

const abrirFases = cache((projetoId: string, documentoId: string) =>
  carregarPagina(enderecoDasFases(projetoId, documentoId), async (sessao) => ({
    aberto: await abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" }),
    tela: montarFases(projetoId, await abrirDocumento(sessao, { projetoId, documentoId })),
  })),
);

export async function generateMetadata({ params }: Propriedades): Promise<Metadata> {
  const { projetoId, documentoId } = await params;
  await abrirFases(projetoId, documentoId);
  return { title: "Fases e estados · CDE" };
}

export default async function PaginaDeFases({ params }: Propriedades) {
  const { projetoId, documentoId } = await params;
  const { aberto, tela } = await abrirFases(projetoId, documentoId);
  return (
    <MolduraDoProjeto aberto={aberto} tela="DOCUMENTOS">
      <FasesEEstados
        tela={tela}
        enderecoDasPastas={aberto.abas.includes("PASTAS") ? `/p/${projetoId}/configuracoes/pastas` : null}
      />
    </MolduraDoProjeto>
  );
}
