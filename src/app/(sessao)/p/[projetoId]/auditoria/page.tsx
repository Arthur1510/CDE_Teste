import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { Skeleton } from "@/components/ui/skeleton";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { consultarAuditoria } from "@/core/use-cases/consultar-auditoria";
import type { ParametrosDaUrl } from "@/core/use-cases/parametros-da-url";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { consultaDe } from "../documentos/endereco";
import { Auditoria, COLUNAS_CARREGANDO, TituloDaAuditoria } from "./auditoria";
import { montarTela } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/auditoria">;

const caminhoDaTela = (projetoId: string, consulta: string) =>
  `/p/${projetoId}/auditoria${consulta && `?${consulta}`}`;

/** Fora do `Suspense`: para quem não coordena, a tela não existe, e a resposta é 404. */
const abrirTela = cache((projetoId: string, consulta: string) =>
  carregarPagina(caminhoDaTela(projetoId, consulta), (sessao) => abrirProjeto(sessao, { projetoId, tela: "AUDITORIA" })),
);

export async function generateMetadata({ params, searchParams }: Propriedades): Promise<Metadata> {
  await abrirTela((await params).projetoId, consultaDe(await searchParams));
  return { title: "Auditoria · CDE" };
}

async function Conteudo({ projetoId, parametros }: { projetoId: string; parametros: ParametrosDaUrl }) {
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) => {
    const auditoria = await consultarAuditoria(sessao, { projetoId, parametros });
    return montarTela({ projetoId, auditoria });
  });
  return <Auditoria tela={tela} />;
}

const titulo = <TituloDaAuditoria />;

const Carregando = () => (
  <ListaComPainel
    titulo={titulo}
    acoes={
      <>
        <Skeleton className="h-11 w-40 md:h-10" />
        <Skeleton className="h-11 w-36 md:h-10" />
        <Skeleton className="h-11 w-36 md:h-10" />
      </>
    }
    rodape={<div className="min-h-12 border-t border-divider" />}
  >
    <DataTableCarregando colunas={COLUNAS_CARREGANDO} />
  </ListaComPainel>
);

export default async function PaginaDeAuditoria({ params, searchParams }: Propriedades) {
  const { projetoId } = await params;
  const parametros = await searchParams;
  const aberto = await abrirTela(projetoId, consultaDe(parametros));
  return (
    <MolduraDoProjeto aberto={aberto} tela="AUDITORIA">
      <DataTableComFalha titulo={titulo}>
        <Suspense fallback={<Carregando />}>
          <Conteudo projetoId={projetoId} parametros={parametros} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDoProjeto>
  );
}
