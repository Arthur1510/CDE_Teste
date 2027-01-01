"use client";

import { cn } from "cn";
import { Clock, Eye, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import type { AcaoDaBarra } from "@/components/domain/ActionBar";
import { ApontamentoStatusBadge, EtiquetaInterno } from "@/components/domain/ApontamentoStatusBadge";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { CampoDeTexto } from "@/components/domain/Formulario";
import {
  responsavelEnxergaNaUi,
  type OpcoesParaApontamentoNaUi,
} from "@/components/domain/apontamento-tipos";
import { AVISO_DE_QUEM_LERA } from "@/components/lib/texto-exibido";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { prepararNovoApontamentoAction } from "../apontamentos/actions";
import { AvisosDaDecisao, BlocoDeApontamentosNaDecisao, QuemPassaAVer } from "../aprovacoes/decidir";
import { cancelarPedido, pedirAprovacao } from "./actions";
import { enderecoDoDocumento } from "./endereco";
import { explicar } from "./paineis";
import type { ApontamentoNoPedidoNaTela, FluxoNaTela, PedidoNaTela } from "./pedido";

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
        <BlocoDeApontamentosNaDecisao decisao={decidir} />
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
  const alvo = fluxo.pedir ?? aberta.alvo;
  return (
    <FormularioPedirAprovacao
      projetoId={projetoId}
      documentoId={documentoId}
      alvo={alvo}
      enviar={enviar}
      aoConcluir={concluir("Aprovação pedida")}
      aoDesistir={aoFechar}
    />
  );
}

interface EscolhaDeDestino {
  readonly tipo: "CONTINUA" | "RESOLVER" | "LIBERAR_VISIBILIDADE";
  readonly novaVisibilidade: "TODAS_EQUIPES" | "EQUIPES_SELECIONADAS";
  readonly novasEquipesIds: readonly string[];
  readonly novoResponsavelId: string;
}

const ESCOLHA_PADRAO: EscolhaDeDestino = {
  tipo: "CONTINUA",
  novaVisibilidade: "TODAS_EQUIPES",
  novasEquipesIds: [],
  novoResponsavelId: "",
};

function FormularioPedirAprovacao({
  projetoId,
  documentoId,
  alvo,
  enviar,
  aoConcluir,
  aoDesistir,
}: {
  readonly projetoId: string;
  readonly documentoId: string;
  readonly alvo: NonNullable<FluxoNaTela["pedir"]>;
  readonly enviar: <T>(resposta: Promise<ResultadoDaAction<T>>) => Promise<ResultadoDaAction<T>>;
  readonly aoConcluir: () => void;
  readonly aoDesistir: () => void;
}) {
  const idBase = useId();
  const apontamentos = alvo.apontamentosEmAberto ?? [];
  const temInterno = apontamentos.some(({ podeLiberar }) => podeLiberar);
  const [escolhas, setEscolhas] = useState<Readonly<Record<string, EscolhaDeDestino>>>({});
  const [opcoes, setOpcoes] = useState<OpcoesParaApontamentoNaUi | null>(null);
  const [carregandoOpcoes, setCarregandoOpcoes] = useState(temInterno);

  useEffect(() => {
    if (!temInterno) return;
    let ativo = true;
    void prepararNovoApontamentoAction({ projetoId }).then((resposta) => {
      if (!ativo) return;
      if (resposta.ok) setOpcoes(resposta.dados);
      setCarregandoOpcoes(false);
    });
    return () => {
      ativo = false;
    };
  }, [projetoId, temInterno]);

  const lerEscolha = (apontamentoId: string): EscolhaDeDestino => escolhas[apontamentoId] ?? ESCOLHA_PADRAO;

  const atualizarEscolha = (apontamentoId: string, mudanca: Partial<EscolhaDeDestino>) => {
    setEscolhas((atual) => ({
      ...atual,
      [apontamentoId]: { ...(atual[apontamentoId] ?? ESCOLHA_PADRAO), ...mudanca },
    }));
  };

  type DestinoMutavel =
    | { apontamentoId: string; destino: "RESOLVER" }
    | {
        apontamentoId: string;
        destino: "LIBERAR_VISIBILIDADE";
        novaVisibilidade: "EQUIPES_SELECIONADAS" | "TODAS_EQUIPES";
        novasEquipesIds: string[];
        novoResponsavelId: string | null;
      };

  const montarDestinos = (): DestinoMutavel[] => {
    const destinos: DestinoMutavel[] = [];
    for (const item of apontamentos) {
      const escolha = lerEscolha(item.id);
      if (escolha.tipo === "RESOLVER") {
        destinos.push({ apontamentoId: item.id, destino: "RESOLVER" });
      } else if (escolha.tipo === "LIBERAR_VISIBILIDADE") {
        destinos.push({
          apontamentoId: item.id,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: escolha.novaVisibilidade,
          novasEquipesIds: escolha.novaVisibilidade === "EQUIPES_SELECIONADAS" ? [...escolha.novasEquipesIds] : [],
          novoResponsavelId: escolha.novoResponsavelId === "" ? null : escolha.novoResponsavelId,
        });
      }
    }
    return destinos;
  };

  const { rxx, versao, dados } = alvo;
  return (
    <Confirmacao
      key="pedir"
      titulo={`Pedir aprovação da ${rxx}${versao ? ` ${versao}` : ""}`}
      rotulo="Pedir aprovação"
      campos={
        <div className="grid gap-4">
          <CampoDeTexto
            nome="oQueMudou"
            rotulo="O que mudou (opcional)"
            ajuda={`${AVISO_DE_QUEM_LERA}. Até 1.000 caracteres.`}
            maxLength={5_000}
          />
          {apontamentos.length > 0 && (
            <section aria-label="Apontamentos em aberto" className="grid gap-3 border-t border-divider pt-3">
              <div className="grid gap-0.5">
                <h4 className="text-sm font-bold text-foreground">
                  Apontamentos em aberto ({apontamentos.length})
                </h4>
                <p className="text-xs text-muted-foreground">
                  Nada aqui impede o pedido. Os destinos escolhidos só são aplicados quando a coordenação aprovar.
                </p>
              </div>
              <ul className="grid gap-3">
                {apontamentos.map((item) => (
                  <BlocoDeDestinoNoPedido
                    key={item.id}
                    idBase={`${idBase}-${item.id}`}
                    item={item}
                    escolha={lerEscolha(item.id)}
                    opcoes={opcoes}
                    carregandoOpcoes={carregandoOpcoes}
                    aoMudar={(mudanca) => atualizarEscolha(item.id, mudanca)}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      }
      confirmar={({ oQueMudou }) => {
        const destinos = montarDestinos();
        return enviar(
          pedirAprovacao({
            projetoId,
            documentoId,
            ...dados,
            oQueMudou,
            ...(destinos.length > 0 && { destinos }),
          }),
        );
      }}
      aoConcluir={aoConcluir}
      aoDesistir={aoDesistir}
    >
      Até a coordenação decidir, o documento não recebe outro arquivo.
    </Confirmacao>
  );
}

function BlocoDeDestinoNoPedido({
  idBase,
  item,
  escolha,
  opcoes,
  carregandoOpcoes,
  aoMudar,
}: {
  readonly idBase: string;
  readonly item: ApontamentoNoPedidoNaTela;
  readonly escolha: EscolhaDeDestino;
  readonly opcoes: OpcoesParaApontamentoNaUi | null;
  readonly carregandoOpcoes: boolean;
  readonly aoMudar: (mudanca: Partial<EscolhaDeDestino>) => void;
}) {
  const equipes = opcoes?.equipes ?? [];
  const responsaveisElegiveis = (opcoes?.responsaveisElegiveis ?? []).filter((pessoa) =>
    responsavelEnxergaNaUi(
      pessoa,
      item.equipeDaDisciplinaId,
      escolha.novaVisibilidade,
      escolha.novasEquipesIds,
    ),
  );
  const novoResponsavelValido = responsaveisElegiveis.some((p) => p.usuarioId === escolha.novoResponsavelId)
    ? escolha.novoResponsavelId
    : "";

  const alternarEquipe = (equipeId: string, marcada: boolean) => {
    const proximas = marcada
      ? [...new Set([...escolha.novasEquipesIds, equipeId])]
      : escolha.novasEquipesIds.filter((id) => id !== equipeId);
    aoMudar({ novasEquipesIds: proximas });
  };

  return (
    <li className="grid gap-2 rounded-lg border border-divider bg-surface/60 p-3">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <bdi className="text-sm font-semibold text-foreground wrap-anywhere">{item.titulo}</bdi>
          <ApontamentoStatusBadge status={item.status} />
          {item.visibilidade === "INTERNO" && <EtiquetaInterno />}
        </div>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Eye aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <span className="wrap-anywhere">Quem vê hoje: {item.quemVeResumo}</span>
        </p>
      </div>

      <fieldset className="grid gap-1.5" aria-label={`Destino de ${item.titulo}`}>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="radio"
            name={`${idBase}-destino`}
            checked={escolha.tipo === "CONTINUA"}
            onChange={() => aoMudar({ tipo: "CONTINUA" })}
            className="size-4 accent-primary"
          />
          <span className="font-semibold text-foreground">
            {item.visibilidade === "INTERNO" ? "Continua interno" : "Continua em aberto"}
          </span>
        </label>

        {item.podeResolver && (
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="radio"
              name={`${idBase}-destino`}
              checked={escolha.tipo === "RESOLVER"}
              onChange={() => aoMudar({ tipo: "RESOLVER" })}
              className="size-4 accent-primary"
            />
            <span className="font-semibold text-foreground">Resolvido nesta revisão</span>
          </label>
        )}

        {item.podeLiberar && (
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="radio"
              name={`${idBase}-destino`}
              checked={escolha.tipo === "LIBERAR_VISIBILIDADE"}
              onChange={() => aoMudar({ tipo: "LIBERAR_VISIBILIDADE" })}
              className="size-4 accent-primary"
            />
            <span className="font-semibold text-foreground">Liberar para equipes</span>
          </label>
        )}
      </fieldset>

      {item.podeLiberar && escolha.tipo === "LIBERAR_VISIBILIDADE" && (
        <div className="grid gap-2.5 rounded-lg border border-divider bg-card p-2.5 text-xs">
          <div className="grid gap-1.5" role="radiogroup" aria-label={`Quem passa a ver ${item.titulo}`}>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={`${idBase}-modo-vis`}
                checked={escolha.novaVisibilidade === "TODAS_EQUIPES"}
                onChange={() => aoMudar({ novaVisibilidade: "TODAS_EQUIPES", novasEquipesIds: [] })}
                className="size-4 accent-primary"
              />
              <span>Todas as equipes</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={`${idBase}-modo-vis`}
                checked={escolha.novaVisibilidade === "EQUIPES_SELECIONADAS"}
                onChange={() => aoMudar({ novaVisibilidade: "EQUIPES_SELECIONADAS" })}
                className="size-4 accent-primary"
              />
              <span>Equipes escolhidas</span>
            </label>
          </div>

          {escolha.novaVisibilidade === "EQUIPES_SELECIONADAS" && (
            <div className="grid gap-1 border-t border-divider pt-2">
              <span className="font-semibold text-muted-foreground">Escolha as equipes</span>
              {carregandoOpcoes ? (
                <p className="text-muted-foreground">Carregando equipes…</p>
              ) : (
                <ul className="grid gap-1">
                  {equipes.map((equipe) => {
                    const ehDaDisciplina = equipe.id === item.equipeDaDisciplinaId;
                    const marcada = ehDaDisciplina || escolha.novasEquipesIds.includes(equipe.id);
                    return (
                      <li key={equipe.id}>
                        <label
                          className={cn(
                            "flex items-center gap-2 py-0.5",
                            ehDaDisciplina ? "cursor-default text-muted-foreground" : "cursor-pointer text-foreground",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={marcada}
                            disabled={ehDaDisciplina}
                            onChange={({ target }) => alternarEquipe(equipe.id, target.checked)}
                            className="size-4 accent-primary"
                          />
                          <span className="wrap-anywhere">{equipe.nome}</span>
                          {ehDaDisciplina && <span className="ml-auto text-muted-foreground">equipe da disciplina</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="grid gap-1 border-t border-divider pt-2">
            <Label htmlFor={`${idBase}-resp`} className="text-xs">
              Quem deve resolver (opcional)
            </Label>
            <NativeSelect
              id={`${idBase}-resp`}
              value={novoResponsavelValido}
              disabled={carregandoOpcoes}
              onChange={({ target }) => aoMudar({ novoResponsavelId: target.value })}
              className="w-full"
            >
              <NativeSelectOption value="">Manter {item.responsavelNome}</NativeSelectOption>
              {responsaveisElegiveis
                .filter((pessoa) => pessoa.usuarioId !== item.responsavelId)
                .map((pessoa) => (
                  <NativeSelectOption key={pessoa.usuarioId} value={pessoa.usuarioId}>
                    {pessoa.nome}
                    {pessoa.equipeNome ? ` (${pessoa.equipeNome})` : pessoa.papelNome ? ` (${pessoa.papelNome})` : ""}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </div>
        </div>
      )}
    </li>
  );
}
