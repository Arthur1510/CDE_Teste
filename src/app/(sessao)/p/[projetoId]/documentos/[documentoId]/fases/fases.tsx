"use client";

import { cn } from "cn";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Cartao, SUPERFICIE, TituloDoCartao } from "@/components/domain/Cartao";
import { DataTable, type Coluna } from "@/components/domain/DataTable";
import { nomeDoEstado } from "@/components/domain/RevisionStatusBadge";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { buttonVariants } from "@/components/ui/button";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { FaseNaTela, TelaDeFases } from "./tela";

const LINK =
  "rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center";

/** Quem quebra é a coluna de texto corrido. */
const EM_UMA_LINHA = "amplo:whitespace-nowrap";

const Travessao = () => (
  <span aria-hidden className="text-muted-foreground">
    —
  </span>
);

const Nada = () => (
  <>
    <Travessao />
    <span className="sr-only">Nenhuma</span>
  </>
);

const tituloDoEstado = (estado: EstadoDaRevisao) => (estado === "WIP" ? "Em elaboração (WIP)" : nomeDoEstado(estado));

const colunaDoEstado = (estado: EstadoDaRevisao): Coluna<FaseNaTela> => ({
  titulo: tituloDoEstado(estado),
  className: cn(EM_UMA_LINHA, estado === "WIP" && "md:min-w-32"),
  celula: ({ nome, revisoes }) => {
    const doEstado = revisoes.filter((revisao) => revisao.estado === estado);
    if (doEstado.length === 0) return <Nada />;
    return (
      <span className="inline-flex flex-wrap gap-x-3">
        {doEstado.map(({ rxx, endereco }) => (
          <Link
            key={rxx}
            href={endereco}
            prefetch={false}
            aria-label={`${rxx}, ${nomeDoEstado(estado)}, ${nome}`}
            className={cn(LINK, "font-mono")}
          >
            {rxx}
          </Link>
        ))}
      </span>
    );
  },
});

const colunasDe = ({ estados, disciplina }: TelaDeFases): Coluna<FaseNaTela>[] => [
  {
    titulo: "Fase",
    celula: ({ nome, publicado }) => (
      <span className={cn("font-semibold", publicado === null && "text-muted-foreground")}>{nome}</span>
    ),
  },
  ...estados.map(colunaDoEstado),
  {
    titulo: "Publicado quer dizer",
    celula: ({ publicado }) =>
      publicado ?? <span className="text-muted-foreground">Não prevista para {disciplina} neste projeto</span>,
  },
  {
    titulo: "A obra recebe?",
    className: EM_UMA_LINHA,
    celula: ({ publicado, obraRecebe }) => {
      if (publicado === null) return <Travessao />;
      return obraRecebe ? <strong>Sim</strong> : "Não";
    },
  },
];

const Explicacao = ({ titulo, children }: { titulo: string; children: string }) => (
  <Cartao className="grid content-start gap-1">
    <TituloDoCartao>{titulo}</TituloDoCartao>
    <p>{children}</p>
  </Cartao>
);

export function FasesEEstados({
  tela,
  enderecoDasPastas,
}: {
  tela: TelaDeFases;
  /** Nulo para quem não escolhe as fases da obra. */
  enderecoDasPastas: string | null;
}) {
  const { titulo, disciplina, fases } = tela;
  return (
    <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-4 overflow-auto px-4 pt-3 pb-6 md:px-6 md:pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <TituloDaPagina>Fases e estados</TituloDaPagina>
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {disciplina}, <bdi>{titulo}</bdi>
          </p>
        </div>
        <Link href={tela.enderecoDoDocumento} className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>
          <ChevronLeft aria-hidden />
          Voltar ao documento
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Explicacao titulo="Fase: quanto o projeto amadureceu">
          Muda poucas vezes, em uma entrega combinada com o cliente.
        </Explicacao>
        <Explicacao titulo="Estado: quem já pode usar a prancha">
          Muda no dia a dia, a cada revisão enviada e aprovada.
        </Explicacao>
      </div>
      <div className={cn(SUPERFICIE, "min-w-0 overflow-auto")}>
        <DataTable
          rotulo="Revisões por fase e estado"
          colunas={colunasDe(tela)}
          itens={fases}
          chave={({ chave }) => chave}
          selecionado={fases.find(({ atual }) => atual)?.chave}
          vazio={null}
        />
      </div>
      <Cartao>
        <ul className="grid list-disc gap-2 pl-5">
          <li>Cada linha é um documento próprio. Ao mudar de fase, a contagem recomeça em <span className="font-mono">R00</span>.</li>
          <li>Cada disciplina pode estar em uma fase diferente.</li>
          <li>
            A coordenação escolhe quais fases a obra recebe
            {enderecoDasPastas && (
              <>
                , em{" "}
                <Link href={enderecoDasPastas} className={LINK}>
                  Configurações, Pastas
                </Link>
              </>
            )}
            .
          </li>
        </ul>
      </Cartao>
    </div>
  );
}
