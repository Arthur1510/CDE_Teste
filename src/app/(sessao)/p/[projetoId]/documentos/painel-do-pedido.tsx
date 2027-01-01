"use client";

import { cn } from "cn";
import { Clock, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { AcaoDaBarra } from "@/components/domain/ActionBar";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { CampoDeTexto } from "@/components/domain/Formulario";
import { AVISO_DE_QUEM_LERA } from "@/components/lib/texto-exibido";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { AvisosDaDecisao, QuemPassaAVer } from "../aprovacoes/decidir";
import { cancelarPedido, pedirAprovacao } from "./actions";
import { enderecoDoDocumento } from "./endereco";
import { explicar } from "./paineis";
import type { FluxoNaTela, PedidoNaTela } from "./pedido";

const Texto = ({ rotulo, children }: { rotulo: string; children: string }) => (
  <p className="wrap-anywhere whitespace-pre-line">
    <span className="font-semibold">{rotulo}: </span>
    <bdi>{children}</bdi>
  </p>
);

/** O do pedido aprovado. */
export const OQueMudou = ({ texto }: { texto?: string }) => texto && <Texto rotulo="O que mudou">{texto}</Texto>;

const SITUACOES = {
  PENDENTE: { titulo: "Esperando decisão", Icone: Clock, verbo: "pediu a aprovação da", cor: "bg-selected" },
  DEVOLVIDO: {
    titulo: "Devolvida",
    Icone: Undo2,
    verbo: "devolveu a",
    cor: "bg-validation-error-bg text-validation-error-fg",
  },
} as const;

/** `enderecoDaOutra`: o da revisão do pedido, para quem o decide e está vendo outra. */
export function PedidoDaRevisao({ pedido, enderecoDaOutra }: { pedido?: PedidoNaTela; enderecoDaOutra?: string }) {
  if (!pedido) return null;
  const { situacao, rxx, versao, quem, quando, oQueMudou, motivo } = pedido;
  const { titulo, Icone, verbo, cor } = SITUACOES[situacao];
  return (
    <section aria-label="Pedido de aprovação" className={cn("grid gap-1 rounded-lg px-3 py-2", cor)}>
      <h3 className="flex items-center gap-1.5 font-bold">
        <Icone aria-hidden className="size-4 shrink-0" />
        {titulo}
      </h3>
      <p className="text-xs wrap-anywhere tabular-nums">
        <bdi className="font-semibold">{quem}</bdi> {verbo}{" "}
        <span className="font-mono whitespace-nowrap">
          {rxx}
          {versao && ` ${versao}`}
        </span>{" "}
        em {quando}
      </p>
      {motivo && <Texto rotulo="Motivo">{motivo}</Texto>}
      {oQueMudou && <Texto rotulo="O que mudou">{oQueMudou}</Texto>}
      {enderecoDaOutra && (
        <Link
          href={enderecoDaOutra}
          prefetch={false}
          className="inline-flex w-fit items-center rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11"
        >
          Abrir a {rxx} para decidir
        </Link>
      )}
    </section>
  );
}

/** Acima das abas, na página e no inspetor: o pedido e o que muda se ele for aprovado, ou a revisão, publicada. */
export const SituacaoDoFluxo = ({
  projetoId,
  documentoId,
  fluxo: { pedido, decidir, decidirOutra },
}: {
  projetoId: string;
  documentoId: string;
  fluxo: FluxoNaTela;
}) => (
  <>
    <PedidoDaRevisao
      pedido={pedido}
      enderecoDaOutra={decidirOutra && enderecoDoDocumento(projetoId, documentoId, decidirOutra)}
    />
    {decidir && (
      <>
        <AvisosDaDecisao decisao={decidir} />
        <QuemPassaAVer decisao={decidir} />
      </>
    )}
  </>
);

type AcaoAberta =
  | { readonly tipo: "PEDIR"; readonly alvo: NonNullable<FluxoNaTela["pedir"]> }
  | { readonly tipo: "CANCELAR"; readonly alvo: NonNullable<FluxoNaTela["cancelar"]> };

/** Qual formulário está aberto e os botões que os abrem. Enviar leva a outra tela. */
export function useAcoesDoFluxo({ pedir, cancelar, enviar }: FluxoNaTela) {
  const router = useRouter();
  const [aberta, setAberta] = useState<AcaoAberta | null>(null);
  const LIVRE = { permitida: true, motivoDoBloqueio: null };
  const acoes: AcaoDaBarra[] = [
    ...(pedir
      ? [{ rotulo: pedir.rotulo, estado: LIVRE, abreFormulario: true, aoAcionar: () => setAberta({ tipo: "PEDIR", alvo: pedir }) }]
      : []),
    ...(cancelar
      ? [
          {
            rotulo: "Cancelar pedido",
            estado: LIVRE,
            abreFormulario: true,
            aoAcionar: () => setAberta({ tipo: "CANCELAR", alvo: cancelar }),
          },
        ]
      : []),
    ...(enviar ? [{ rotulo: "Enviar arquivo", estado: enviar.estado, aoAcionar: () => router.push(enviar.endereco) }] : []),
  ];
  return { acoes, aberta, fechar: () => setAberta(null) };
}

const REVISAO_SUMIU = "Esta revisão não existe mais ou você não tem mais acesso a ela.";

export function FormularioDoFluxo({
  projetoId,
  documentoId,
  fluxo,
  aberta,
  aoFechar,
}: {
  projetoId: string;
  documentoId: string;
  fluxo: FluxoNaTela;
  aberta: AcaoAberta | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  if (!aberta) return null;

  /** Se outra pessoa mudou a revisão, a tela passa a mostrar a atual, e a mensagem continua no formulário. */
  const enviar = async <T,>(resposta: Promise<ResultadoDaAction<T>>) => {
    const resultado = await explicar(resposta, REVISAO_SUMIU);
    if (!resultado.ok && resultado.erro.codigo === "CONFLITO") router.refresh();
    return resultado;
  };
  const concluir = (mensagem: string) => () => {
    toast.success(mensagem);
    router.refresh();
    aoFechar();
  };

  if (aberta.tipo === "CANCELAR") {
    const { submissaoId, rxx } = fluxo.cancelar ?? aberta.alvo;
    return (
      <Confirmacao
        key="cancelar"
        titulo={`Cancelar o pedido da ${rxx}?`}
        rotulo="Cancelar pedido"
        destrutiva
        confirmar={() => enviar(cancelarPedido({ projetoId, submissaoId }))}
        aoConcluir={concluir("Pedido cancelado")}
        aoDesistir={aoFechar}
      >
        Ela continua em WIP e volta a receber arquivos. Depois, é possível pedir aprovação de novo.
      </Confirmacao>
    );
  }
  const { rxx, versao, dados } = fluxo.pedir ?? aberta.alvo;
  return (
    <Confirmacao
      key="pedir"
      titulo={`Pedir aprovação da ${rxx}${versao ? ` ${versao}` : ""}`}
      rotulo="Pedir aprovação"
      // Abaixo do limite da action: um texto longo demais volta com o motivo.
      campos={
        <CampoDeTexto
          nome="oQueMudou"
          rotulo="O que mudou (opcional)"
          ajuda={`${AVISO_DE_QUEM_LERA}. Até 1.000 caracteres.`}
          maxLength={5_000}
        />
      }
      confirmar={({ oQueMudou }) => enviar(pedirAprovacao({ projetoId, documentoId, ...dados, oQueMudou }))}
      aoConcluir={concluir("Aprovação pedida")}
      aoDesistir={aoFechar}
    >
      Até a coordenação decidir, o documento não recebe outro arquivo.
    </Confirmacao>
  );
}
