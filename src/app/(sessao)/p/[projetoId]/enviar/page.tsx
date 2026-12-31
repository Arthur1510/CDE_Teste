import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { prepararEnvio, type SubpastaDoEnvio } from "@/core/use-cases/preparar-envio";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { enderecoDeEnviar, enderecoDosDocumentos } from "../documentos/endereco";
import { Envio } from "./envio";

type Propriedades = PageProps<"/p/[projetoId]/enviar">;

const abrirEnvio = cache((projetoId: string, pastaId: string | undefined) =>
  carregarPagina(enderecoDeEnviar(projetoId, pastaId), async (sessao) => ({
    aberto: await abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" }),
    preparo: await prepararEnvio(sessao, { projetoId, pastaId }),
  })),
);

async function abrir({ params, searchParams }: Propriedades) {
  const [{ projetoId }, { pasta }] = await Promise.all([params, searchParams]);
  return abrirEnvio(projetoId, [pasta].flat()[0]);
}

export async function generateMetadata(propriedades: Propriedades): Promise<Metadata> {
  await abrir(propriedades);
  return { title: "Enviar arquivos · CDE" };
}

function DestinoDosNovos({ projetoId, subpasta }: { projetoId: string; subpasta: SubpastaDoEnvio }) {
  const { id, disciplina, fase, caminho } = subpasta;
  const lugar = { disciplinaId: disciplina.id, fase: fase.valor, pastaId: id };
  return (
    <p className="basis-full text-xs wrap-anywhere">
      Documentos novos de {disciplina.nome}, {fase.nome}, entram na subpasta{" "}
      <Link
        href={enderecoDosDocumentos(projetoId, { lugar })}
        className="rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:py-3.5"
      >
        {caminho.map(semInverterDirecao).join(" / ")}
      </Link>
      . Os demais ficam fora das subpastas.
    </p>
  );
}

export default async function PaginaDeEnvio(propriedades: Propriedades) {
  const { aberto, preparo } = await abrir(propriedades);
  return (
    <MolduraDoProjeto aberto={aberto} tela="DOCUMENTOS">
      <div className="flex flex-wrap items-baseline gap-x-3 px-4 pt-3 pb-4 md:px-6 md:pt-5">
        <TituloDaPagina>Enviar arquivos</TituloDaPagina>
        <p className="text-xs text-muted-foreground">Equipe {preparo.equipe} · entram em elaboração (WIP)</p>
        {preparo.subpasta && <DestinoDosNovos projetoId={aberto.projeto.id} subpasta={preparo.subpasta} />}
      </div>
      <Envio projetoId={aberto.projeto.id} preparo={preparo} />
    </MolduraDoProjeto>
  );
}
