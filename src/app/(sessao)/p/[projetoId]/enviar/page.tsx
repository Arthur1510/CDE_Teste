import type { Metadata } from "next";
import { cache } from "react";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { prepararEnvio } from "@/core/use-cases/preparar-envio";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { Envio } from "./envio";

type Propriedades = PageProps<"/p/[projetoId]/enviar">;

const abrirEnvio = cache((projetoId: string) =>
  carregarPagina(`/p/${projetoId}/enviar`, async (sessao) => ({
    aberto: await abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" }),
    preparo: await prepararEnvio(sessao, { projetoId }),
  })),
);

export async function generateMetadata({ params }: Propriedades): Promise<Metadata> {
  await abrirEnvio((await params).projetoId);
  return { title: "Enviar arquivos · CDE" };
}

export default async function PaginaDeEnvio({ params }: Propriedades) {
  const { aberto, preparo } = await abrirEnvio((await params).projetoId);
  return (
    <MolduraDoProjeto aberto={aberto} tela="DOCUMENTOS">
      <div className="flex flex-wrap items-baseline gap-x-3 px-4 pt-3 pb-4 md:px-6 md:pt-5">
        <TituloDaPagina>Enviar arquivos</TituloDaPagina>
        <p className="text-xs text-muted-foreground">Equipe {preparo.equipe} · entram em elaboração (WIP)</p>
      </div>
      <Envio projetoId={aberto.projeto.id} preparo={preparo} />
    </MolduraDoProjeto>
  );
}
