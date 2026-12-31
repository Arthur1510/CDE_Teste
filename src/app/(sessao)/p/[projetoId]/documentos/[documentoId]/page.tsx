import type { Metadata } from "next";
import { cache } from "react";
import { naoEncontrado } from "@/core/domain/erros";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { obterHistorico } from "@/core/use-cases/obter-historico";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../../moldura";
import { prepararDecisoes } from "../decisoes";
import { consultaDe, enderecoDoDocumento } from "../endereco";
import { Documento } from "./documento";
import { montarPagina } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/documentos/[documentoId]">;

/** Só lê: quem registra que a prancha foi aberta é o visualizador, já na tela. */
const abrirPagina = cache((projetoId: string, documentoId: string, consulta: string) =>
  carregarPagina(`${enderecoDoDocumento(projetoId, documentoId)}${consulta && `?${consulta}`}`, async (sessao) => {
    const aberto = await abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" });
    const documento = await abrirDocumento(sessao, { projetoId, documentoId });
    const historico = await obterHistorico(sessao, { projetoId, documentoId });
    const parametros = new URLSearchParams(consulta);
    const pedido = { rxx: parametros.get("rev") ?? "", versao: parametros.get("versao") ?? "" };
    const preparadas = await prepararDecisoes(sessao, projetoId, documento);
    const tela = montarPagina({ projetoId, documento, historico, preparadas, ...pedido });
    if (!tela) throw naoEncontrado();
    return { aberto, tela };
  }),
);

const abrir = async ({ params, searchParams }: Propriedades) => {
  const { projetoId, documentoId } = await params;
  return abrirPagina(projetoId, documentoId, consultaDe(await searchParams));
};

export async function generateMetadata(propriedades: Propriedades): Promise<Metadata> {
  const { tela } = await abrir(propriedades);
  const { codigo, rxx, versaoAnterior } = tela;
  return { title: `${codigo} ${rxx}${versaoAnterior ? ` ${versaoAnterior.nome}` : ""} · CDE` };
}

export default async function PaginaDoDocumento(propriedades: Propriedades) {
  const { aberto, tela } = await abrir(propriedades);
  return (
    <MolduraDoProjeto aberto={aberto} tela="DOCUMENTOS">
      <Documento projetoId={aberto.projeto.id} tela={tela} />
    </MolduraDoProjeto>
  );
}
