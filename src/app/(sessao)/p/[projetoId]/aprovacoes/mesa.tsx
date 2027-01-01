"use client";

import { cn } from "cn";
import { ChevronDown, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ActionBar } from "@/components/domain/ActionBar";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { PranchaViewer } from "@/components/domain/PranchaViewer";
import { RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { useFocoEmprestado } from "@/components/hooks/use-foco-emprestado";
import { useHaMaisAbaixo } from "@/components/hooks/use-ha-mais-abaixo";
import { temTextoPorEnviar } from "@/components/lib/texto-por-enviar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Baixar } from "../documentos/baixar";
import { OQueMudou } from "../documentos/painel-do-pedido";
import { pedirEndereco } from "../documentos/pedir-endereco";
import type { ArquivoNoInspetor } from "../documentos/tela";
import { AvisosDaDecisao, BlocoDeApontamentosNaDecisao, QuemPassaAVer, useDecidir } from "./decidir";
import { LARGURA_DA_MESA } from "./largura";
import type { MesaNaTela, TelaDeAprovacoes } from "./tela";

/** Percorrer a fila não pode abrir um PDF por item: além de pesar, cada abertura fica registrada. */
const ESPERA_EM_MS = 500;
/** Acompanha a da tela: o que embasa a decisão vem logo abaixo e precisa estar à vista. */
const ALTURA_DA_PRANCHA = "lg:h-[clamp(11rem,26dvh,20rem)]";

const LINK =
  "inline-flex items-center rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

/** O cartão ao lado da lista ou, abaixo de 1024 px, no lugar dela. */
export function CartaoDaMesa({
  acima,
  titulo,
  aoFechar,
  rodape,
  comFormulario = false,
  tomaOFoco = true,
  className,
  children,
}: {
  acima?: ReactNode;
  titulo: ReactNode;
  aoFechar: () => void;
  /** Sempre à vista. */
  rodape?: ReactNode;
  /** No rodapé. Em telas estreitas, ele toma o lugar do resto. */
  comFormulario?: boolean;
  tomaOFoco?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>(tomaOFoco);
  const [corpo, haMais] = useHaMaisAbaixo<HTMLDivElement>();
  return (
    <section
      aria-labelledby={id}
      // O Esc de um diálogo aberto daqui também chega, embora ele esteja em outro lugar da página.
      onKeyDown={({ key, currentTarget, target }) => {
        if (key === "Escape" && currentTarget.contains(target as Node) && !temTextoPorEnviar(currentTarget)) aoFechar();
      }}
      className={cn(SUPERFICIE, LARGURA_DA_MESA, "flex max-h-full flex-col overflow-hidden", className)}
    >
      <div className="flex shrink-0 items-start justify-between gap-2 pt-3 pr-3 pb-2 pl-4 md:pl-5">
        <div className="grid min-w-0 gap-0.5 pt-1">
          {acima}
          <h2 id={id} ref={cabecalho} tabIndex={-1} data-foco-reserva className="text-lg font-bold outline-none wrap-anywhere">
            {titulo}
          </h2>
        </div>
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={aoFechar} className="max-lg:size-11">
          <X />
        </Button>
      </div>
      <div className={cn("relative flex min-h-0 flex-col", comFormulario && "max-lg:hidden")}>
        {/* A folga da rolagem é a altura do sinal: sem ela, o foco pararia por baixo dele. */}
        <div ref={corpo} className="min-h-0 scroll-pb-10 overflow-auto">
          {/* Sem `auto-rows-max`, a prancha, que pode encolher, ficaria por baixo do que vem depois dela. */}
          <div className="grid auto-rows-max grid-cols-1 content-start gap-3 px-4 pt-1 pb-5 md:px-5">{children}</div>
        </div>
        {haMais && (
          <div
            aria-hidden
            data-slot="ha-mais-abaixo"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-center gap-1 bg-linear-to-t from-card from-60% to-transparent pt-4 pb-1 text-xs font-semibold text-primary"
          >
            Mais abaixo
            <ChevronDown className="size-4" />
          </div>
        )}
      </div>
      {rodape && (
        <div
          className={cn(
            "shrink-0 overflow-auto border-t border-divider px-4 py-3 md:px-5",
            comFormulario && "lg:max-h-[60%] max-lg:min-h-0 max-lg:shrink",
          )}
        >
          {rodape}
        </div>
      )}
    </section>
  );
}

const Fato = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
    <dt className="text-muted-foreground">{nome}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
);

const Quem = ({ quem, quando }: { quem?: string; quando: string }) => (
  <>
    {quem && (
      <>
        <bdi className="font-semibold">{quem}</bdi>,{" "}
      </>
    )}
    <span className="tabular-nums">{quando}</span>
  </>
);

function PranchaDaMesa({
  projetoId,
  pdf,
  codigo,
  rxx,
}: {
  projetoId: string;
  pdf: ArquivoNoInspetor;
  codigo: string;
  rxx: string;
}) {
  const [parou, setParou] = useState(false);
  useEffect(() => {
    const relogio = setTimeout(() => setParou(true), ESPERA_EM_MS);
    return () => clearTimeout(relogio);
  }, []);
  // Já com a altura do visualizador: o que vem abaixo não salta quando ele chega.
  if (!parou) return <div aria-hidden className={cn("h-60 rounded-xl bg-border/60", ALTURA_DA_PRANCHA)} />;
  return (
    <PranchaViewer
      pedirEndereco={() => pedirEndereco(projetoId, pdf.id)}
      baixar={<Baixar projetoId={projetoId} arquivos={[pdf]} />}
      cabecalhoTelaCheia={
        <>
          <CodigoDocumento codigo={codigo} />
          <span className="font-mono text-xs font-semibold">{rxx}</span>
        </>
      }
      className={ALTURA_DA_PRANCHA}
    />
  );
}

function Conteudo({ projetoId, mesa }: { projetoId: string; mesa: MesaNaTela }) {
  const { codigo, decisao, estado, disciplina, fase, pedida, compartilhada, oQueMudou, devolucao, valendo, arquivos, pdf } = mesa;
  return (
    <>
      <AvisosDaDecisao decisao={decisao} />
      <BlocoDeApontamentosNaDecisao decisao={decisao} />
      {pdf ? (
        <PranchaDaMesa projetoId={projetoId} pdf={pdf} codigo={codigo} rxx={decisao.rxx} />
      ) : (
        <p className="rounded-lg bg-surface px-3 py-2">
          Esta revisão não tem PDF. Baixe o arquivo para abri-lo no programa em que foi feito.
        </p>
      )}
      <QuemPassaAVer decisao={decisao} />
      {devolucao && (
        <section aria-label="Devolução anterior" className="grid gap-1 rounded-lg bg-status-wip-bg px-3 py-2 text-status-wip-fg">
          <h3 className="flex items-center gap-1.5 font-semibold">
            <Undo2 aria-hidden className="size-4 shrink-0" />
            <span>
              A{" "}
              <span className="font-mono">
                {devolucao.rxx} {devolucao.versao}
              </span>{" "}
              foi devolvida
            </span>
          </h3>
          <p className="wrap-anywhere whitespace-pre-line">
            <bdi>{devolucao.motivo}</bdi>
          </p>
          <p className="text-xs">
            <Quem quem={devolucao.quem} quando={devolucao.quando} />
          </p>
        </section>
      )}
      <OQueMudou texto={oQueMudou} />
      <dl className="grid gap-2 border-t border-divider pt-3">
        <Fato nome="Revisão">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono font-semibold">
              {decisao.rxx} {decisao.versao && <span className="text-xs font-normal text-muted-foreground">{decisao.versao}</span>}
            </span>
            <RevisionStatusBadge estado={estado} pendente={decisao.tipo === "PEDIDO"} />
          </span>
        </Fato>
        {compartilhada && (
          <Fato nome="Compartilhada">
            <Quem {...compartilhada} />
          </Fato>
        )}
        {pedida && (
          <Fato nome="Pedido por">
            <Quem {...pedida} />
          </Fato>
        )}
        <Fato nome="Valendo hoje">
          {valendo ? (
            <span className="flex flex-wrap items-center gap-2">
              <Link href={valendo.endereco} prefetch={false} aria-label={`Abrir a ${valendo.rxx}, que está valendo`} className={cn(LINK, "font-mono")}>
                {valendo.rxx}
              </Link>
              <RevisionStatusBadge estado={valendo.estado} />
            </span>
          ) : decisao.tipo === "PEDIDO" ? (
            "Nenhuma: esta é a primeira"
          ) : (
            "Esta mesma, para quem vê compartilhados"
          )}
        </Fato>
        <Fato nome="Lugar">
          {disciplina} / {fase}
        </Fato>
      </dl>
      <section aria-label="Arquivos" className="grid gap-2 border-t border-divider pt-3">
        <h3 className="font-semibold">Arquivos</h3>
        <ul className="grid gap-2">
          {arquivos.map(({ id, nome, tamanho }) => (
            <li key={id} className="flex items-baseline justify-between gap-3">
              <bdi className="min-w-0 font-mono text-xs wrap-anywhere">{nome}</bdi>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{tamanho}</span>
            </li>
          ))}
        </ul>
        <Baixar projetoId={projetoId} arquivos={arquivos} />
      </section>
    </>
  );
}

/** Monte-a com uma `key` por item: é o que fecha a prancha do anterior. */
export function Mesa({
  projetoId,
  situacao,
  tituloDaLinha,
  proximo,
  aoDecidir,
  aoFechar,
}: {
  projetoId: string;
  /** Nula se já não há o que decidir. */
  situacao: MesaNaTela | "CARREGANDO" | null;
  /** Para já abrir com o nome, antes da resposta do servidor. */
  tituloDaLinha?: string;
  proximo: TelaDeAprovacoes["proximo"];
  aoDecidir: (proximo: string) => void;
  aoFechar: () => void;
}) {
  // A última que o servidor mandou: se outra pessoa decidir com a mesa aberta, o que está à vista e o texto digitado ficam.
  const [ultima, setUltima] = useState<{ mesa: MesaNaTela; proximo: string } | null>(null);
  if (situacao !== null && situacao !== "CARREGANDO" && ultima?.mesa !== situacao) setUltima({ mesa: situacao, proximo });
  const mesa = situacao === "CARREGANDO" ? null : (situacao ?? ultima?.mesa ?? null);
  const jaDecidida = situacao === null;
  const depois = ultima?.proximo ?? proximo;

  const { acoes, ocupada, falha, formulario, dialogo } = useDecidir({
    projetoId,
    decisao: jaDecidida ? undefined : mesa?.decisao,
    aoDecidir: () => aoDecidir(depois),
  });

  if (!mesa) {
    return (
      <CartaoDaMesa titulo={jaDecidida ? "Já não há o que decidir" : (tituloDaLinha ?? "Carregando")} aoFechar={aoFechar}>
        {jaDecidida ? (
          <>
            <p>Esta revisão já foi decidida, ou não existe mais.</p>
            <SeguirNaFila proximo={depois} />
          </>
        ) : (
          <div role="status" className="grid gap-3">
            <span className="sr-only">Carregando…</span>
            <Skeleton className={cn("h-60 rounded-xl", ALTURA_DA_PRANCHA)} />
            {["w-2/3", "w-1/2", "w-3/4"].map((largura) => (
              <Skeleton key={largura} className={cn("h-5", largura)} />
            ))}
          </div>
        )}
      </CartaoDaMesa>
    );
  }
  return (
    <CartaoDaMesa
      acima={
        <Link
          href={mesa.enderecoDoDocumento}
          prefetch={false}
          aria-label={`Abrir a página de ${mesa.codigo}`}
          className={cn(LINK, "w-fit max-w-full text-xs")}
        >
          <CodigoDocumento codigo={mesa.codigo} />
        </Link>
      }
      titulo={
        <>
          <bdi>{mesa.titulo}</bdi>, <span className="font-mono">{mesa.decisao.rxx}</span>
        </>
      }
      aoFechar={aoFechar}
      comFormulario={formulario !== null}
      rodape={
        <div className="grid gap-3">
          {formulario ?? <ActionBar acoes={acoes} ocupada={ocupada} falha={falha} />}
          {jaDecidida && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {!falha && !formulario && <p>Esta revisão já foi decidida.</p>}
              <SeguirNaFila proximo={depois} />
            </div>
          )}
          {dialogo}
        </div>
      }
    >
      <Conteudo projetoId={projetoId} mesa={mesa} />
    </CartaoDaMesa>
  );
}

const SeguirNaFila = ({ proximo }: { proximo: string }) => (
  <Link
    href={proximo}
    prefetch={false}
    scroll={false}
    className={cn(buttonVariants({ variant: "outline" }), "w-fit max-md:h-11")}
  >
    Seguir na fila
  </Link>
);
