"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar, type AcaoDaBarra } from "@/components/domain/ActionBar";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { ConfirmacaoEmDialogo } from "@/components/domain/ConfirmacaoEmDialogo";
import { CampoDeTexto } from "@/components/domain/Formulario";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import type { AcaoDaFila } from "@/core/domain/policies";
import { lerMotivoDaDevolucao } from "@/core/domain/submissao";
import { aprovarEmLote, devolverEmLote, publicarEmLote } from "./actions";
import { conferir, FOLGA_DO_TEXTO, NAO_TEM_VOLTA } from "./decidir";
import { contarItens, descreverLote, lerResultado, type ResultadoDoLote } from "./lote";
import { CartaoDaMesa } from "./mesa";
import type { DecisaoDoLote, ItemNaTela, TelaDeAprovacoes } from "./tela";

const NOMES: Readonly<Record<AcaoDaFila, string>> = { aprovar: "Aprovar", devolver: "Devolver", publicar: "Publicar" };

/** O que não está em `descreverLote`, que conta casos. */
const CONSEQUENCIAS: Readonly<Record<AcaoDaFila, string>> = {
  aprovar: `As revisões passam a ser vistas por todas as equipes. ${NAO_TEM_VOLTA}`,
  devolver: "As revisões continuam em WIP, e cada equipe lê o motivo.",
  publicar: `As revisões são publicadas sem ressalvas, para a obra e os leitores que as recebem. ${NAO_TEM_VOLTA}`,
};

const Lista = ({ tipo, itens }: Pick<TelaDeAprovacoes, "tipo" | "itens">) => (
  <ul aria-label={tipo === "PEDIDO" ? "Pedidos selecionados" : "Revisões selecionadas"} className="grid divide-y divide-divider">
    {itens.map(({ revisaoId, codigo, rxx, titulo, apontamentosEmAberto }) => (
      <li key={revisaoId} className="grid gap-0.5 py-2 first:pt-0">
        <span className="font-mono text-xs wrap-anywhere">
          {codigo} <span className="font-semibold">{rxx}</span>
        </span>
        <bdi className="wrap-anywhere">{titulo}</bdi>
        {apontamentosEmAberto && (
          <span className="text-xs font-semibold text-status-wip-fg tabular-nums">
            {apontamentosEmAberto}{" "}
            {apontamentosEmAberto === 1 ? "apontamento em aberto" : "apontamentos em aberto"}
          </span>
        )}
      </li>
    ))}
  </ul>
);

const Frases = ({ frases }: { frases: readonly string[] }) =>
  frases.length > 0 && (
    <ul className="grid list-disc gap-1 pl-5">
      {frases.map((frase) => (
        <li key={frase}>{frase}</li>
      ))}
    </ul>
  );

export function ResumoDoLote({
  projetoId,
  tipo,
  acoes: permitidas,
  itens,
  aoDecidir,
  aoFechar,
  soAoLado,
}: {
  projetoId: string;
  tipo: TelaDeAprovacoes["tipo"];
  acoes: TelaDeAprovacoes["acoes"];
  itens: readonly ItemNaTela[];
  aoDecidir: (resultado: ResultadoDoLote) => void;
  aoFechar: () => void;
  /** Acompanha as marcas da lista: onde não cabe com ela, não aparece. */
  soAoLado: boolean;
}) {
  const router = useRouter();
  const [escrevendo, setEscrevendo] = useState(false);
  const [confirmando, setConfirmando] = useState<{ acao: AcaoDaFila; motivo: string } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const comecar = (seguir: () => void) => () => {
    setFalha(null);
    seguir();
  };
  const quantos = itens.length;
  const principal = tipo === "PEDIDO" ? "aprovar" : "publicar";
  const botao = (acao: AcaoDaFila, resto: Pick<AcaoDaBarra, "aoAcionar" | "tipo">): AcaoDaBarra => ({
    rotulo: `${NOMES[acao]} ${quantos}`,
    estado: permitidas[acao],
    ...resto,
  });
  const confirmar = (acao: AcaoDaFila) => comecar(() => setConfirmando({ acao, motivo: "" }));
  const acoes =
    tipo === "PEDIDO"
      ? [
          botao("aprovar", { tipo: "PRINCIPAL", aoAcionar: confirmar("aprovar") }),
          botao("devolver", { tipo: "DESTRUTIVA", aoAcionar: comecar(() => setEscrevendo(true)) }),
        ]
      : [botao("publicar", { tipo: "PRINCIPAL", aoAcionar: confirmar("publicar") })];

  const enviar = ({ acao, motivo }: { acao: AcaoDaFila; motivo: string }): Promise<ResultadoDaAction<DecisaoDoLote[]>> => {
    const submissoes = itens.map(({ submissaoId }) => submissaoId!);
    switch (acao) {
      case "aprovar":
        return aprovarEmLote({ projetoId, submissoes });
      case "devolver":
        return devolverEmLote({ projetoId, submissoes, motivo });
      case "publicar":
        return publicarEmLote({
          projetoId,
          itens: itens.map(({ documentoId, revisaoId }) => ({ documentoId, revisaoId })),
        });
    }
  };

  return (
    <CartaoDaMesa
      titulo={`${contarItens(principal, quantos)} no lote`}
      aoFechar={aoFechar}
      comFormulario={escrevendo}
      tomaOFoco={!soAoLado}
      className={soAoLado ? "max-lg:hidden" : undefined}
      rodape={
        <>
          {escrevendo ? (
            <Confirmacao
              titulo={`Devolver ${contarItens("devolver", quantos)}`}
              falha={falha}
              rotulo={`Devolver ${quantos}`}
              destrutiva
              campos={
                <CampoDeTexto
                  nome="motivo"
                  rotulo="O que precisa ser corrigido"
                  ajuda="O mesmo texto vai para todos. Até 1.000 caracteres."
                  maxLength={FOLGA_DO_TEXTO}
                  required
                />
              }
              confirmar={async ({ motivo }) => conferir(() => lerMotivoDaDevolucao(motivo))}
              aoConcluir={(motivo) => comecar(() => setConfirmando({ acao: "devolver", motivo }))()}
              aoDesistir={comecar(() => setEscrevendo(false))}
            >
              {CONSEQUENCIAS.devolver}
            </Confirmacao>
          ) : (
            <ActionBar acoes={acoes} falha={falha} />
          )}
          {confirmando && (
            <ConfirmacaoEmDialogo
              titulo={`${NOMES[confirmando.acao]} ${contarItens(confirmando.acao, quantos)}?`}
              rotulo={`${NOMES[confirmando.acao]} ${quantos}`}
              destrutiva={confirmando.acao === "devolver"}
              confirmar={() => enviar(confirmando)}
              aoResponder={(resposta) => {
                if (resposta.ok) return aoDecidir(lerResultado(confirmando.acao, itens, resposta.dados));
                setConfirmando(null);
                setFalha(resposta.erro.mensagem);
                router.refresh();
              }}
              aoFechar={() => {
                setConfirmando(null);
                // Sem resposta, parte do lote pode ter passado: a lista mostra o que ainda espera.
                router.refresh();
              }}
            >
              {confirmando.acao === "devolver" && (
                <p className="max-h-32 overflow-auto rounded-lg bg-surface px-3 py-2 wrap-anywhere whitespace-pre-line">
                  <span className="font-semibold">Motivo: </span>
                  <bdi>{confirmando.motivo}</bdi>
                </p>
              )}
              <p>{CONSEQUENCIAS[confirmando.acao]}</p>
              <Frases frases={descreverLote(confirmando.acao, itens)} />
            </ConfirmacaoEmDialogo>
          )}
        </>
      }
    >
      <Frases frases={descreverLote(escrevendo ? "devolver" : principal, itens, { antesDeEscolher: true })} />
      <Lista tipo={tipo} itens={itens} />
    </CartaoDaMesa>
  );
}

/** Fica até a pessoa dispensar: é o único lugar que diz o motivo de cada recusa. */
export const ResultadoNaMesa = ({
  resultado: { titulo, recusas },
  aoFechar,
}: {
  resultado: ResultadoDoLote;
  aoFechar: () => void;
}) => (
  <CartaoDaMesa
    titulo={titulo}
    aoFechar={aoFechar}
    rodape={
      <Button variant="outline" onClick={aoFechar} className="max-md:h-11">
        Entendi
      </Button>
    }
  >
    {recusas.length === 0 ? (
      <p>Todos os selecionados passaram.</p>
    ) : (
      <ul aria-label="Não passaram" className="grid divide-y divide-divider">
        {recusas.map(({ revisaoId, codigo, rxx, titulo: nome, motivo }) => (
          <li key={revisaoId} className="grid gap-0.5 py-2 first:pt-0">
            <span className="font-mono text-xs wrap-anywhere">
              {codigo} <span className="font-semibold">{rxx}</span>
            </span>
            <bdi className="wrap-anywhere">{nome}</bdi>
            <span className="text-destructive wrap-anywhere">{motivo}</span>
          </li>
        ))}
      </ul>
    )}
  </CartaoDaMesa>
);
