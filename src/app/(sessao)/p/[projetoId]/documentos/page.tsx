import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { buttonVariants } from "@/components/ui/button";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";

type Propriedades = PageProps<"/p/[projetoId]/documentos">;

const abrirDocumentos = cache((projetoId: string) =>
  carregarPagina(`/p/${projetoId}/documentos`, (sessao) => abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" })),
);

export async function generateMetadata({ params }: Propriedades): Promise<Metadata> {
  await abrirDocumentos((await params).projetoId);
  return { title: "Documentos · CDE" };
}

export default async function PaginaDeDocumentos({ params }: Propriedades) {
  const aberto = await abrirDocumentos((await params).projetoId);
  return (
    <MolduraDoProjeto aberto={aberto} tela="DOCUMENTOS">
      <h1 className="px-4 py-4 text-lg font-semibold md:px-6">Documentos</h1>
      <div className="min-h-0 flex-1 overflow-auto border-t">
        <EstadoVazio
          titulo="Ainda não há documentos"
          acao={
            aberto.allowedActions.criarEquipe.permitida && (
              <Link
                href={`/p/${aberto.projeto.id}/configuracoes/equipes`}
                className={cn(buttonVariants({ variant: "outline" }), "h-11 md:h-8")}
              >
                Organizar as equipes
              </Link>
            )
          }
        >
          Os documentos do projeto que você pode ver aparecerão aqui.
        </EstadoVazio>
      </div>
    </MolduraDoProjeto>
  );
}
