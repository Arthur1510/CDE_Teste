import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { AbasCarregando } from "@/components/domain/Abas";
import { DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { ListaDeAvisosCarregando } from "@/components/domain/ListaDeAvisos";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { listarAvisos } from "@/core/use-cases/listar-avisos";
import type { ParametrosDaUrl } from "@/core/use-cases/parametros-da-url";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { consultaDe } from "../documentos/endereco";
import { AcoesDosAvisos, Avisos } from "./avisos";
import { montarTela } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/avisos">;

const caminhoDaTela = (projetoId: string, consulta: string) => `/p/${projetoId}/avisos${consulta && `?${consulta}`}`;

/** Fora do `Suspense`: para quem não é membro, a tela não existe, e a resposta é 404. */
const abrirTela = cache((projetoId: string, consulta: string) =>
  carregarPagina(caminhoDaTela(projetoId, consulta), (sessao) => abrirProjeto(sessao, { projetoId, tela: "AVISOS" })),
);

export async function generateMetadata({ params, searchParams }: Propriedades): Promise<Metadata> {
  await abrirTela((await params).projetoId, consultaDe(await searchParams));
  return { title: "Avisos · CDE" };
}

async function Conteudo({ projetoId, parametros }: { projetoId: string; parametros: ParametrosDaUrl }) {
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) =>
    montarTela({ projetoId, listados: await listarAvisos(sessao, { projetoId, parametros }), agora: sessao.agora }),
  );
  return <Avisos tela={tela} />;
}

const titulo = <TituloDaPagina>Avisos</TituloDaPagina>;

const Carregando = () => (
  <ListaComPainel
    titulo={titulo}
    acoes={<AcoesDosAvisos />}
    topo={<AbasCarregando quantas={2} />}
    rodape={<div className="min-h-12 border-t border-divider" />}
    rodapeRolaNoCelular
  >
    <ListaDeAvisosCarregando />
  </ListaComPainel>
);

export default async function PaginaDeAvisos({ params, searchParams }: Propriedades) {
  const { projetoId } = await params;
  const parametros = await searchParams;
  const aberto = await abrirTela(projetoId, consultaDe(parametros));
  return (
    <MolduraDoProjeto aberto={aberto} tela="AVISOS">
      <DataTableComFalha titulo={titulo}>
        <Suspense fallback={<Carregando />}>
          <Conteudo projetoId={projetoId} parametros={parametros} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDoProjeto>
  );
}
