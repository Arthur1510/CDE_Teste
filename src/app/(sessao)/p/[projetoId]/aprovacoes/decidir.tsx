"use client";

import { cn } from "cn";
import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { AcaoDaBarra } from "@/components/domain/ActionBar";
import { ApontamentoStatusBadge, EtiquetaInterno } from "@/components/domain/ApontamentoStatusBadge";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { ConfirmacaoEmDialogo } from "@/components/domain/ConfirmacaoEmDialogo";
import { CampoDeTexto } from "@/components/domain/Formulario";
import { focoDeReserva } from "@/components/hooks/use-foco-emprestado";
import { lerRessalvas } from "@/core/domain/documento";
import { ErroDeDominio, type ResultadoDaAction } from "@/core/domain/erros";
import { Aviso } from "../configuracoes/aviso";
import { explicar } from "../documentos/paineis";
import { aprovarPedido, devolverPedido, publicarRevisao } from "./actions";
import { descreverArquivamento, descreverMaisNova, descreverQuemPassaAVer, type DecisaoNaTela, type GrupoDePessoas } from "./decisao";

export const SEM_RESPOSTA = "Não foi possível concluir. Confira a sua conexão e tente de novo.";
export const NAO_TEM_VOLTA = "Não dá para desfazer: uma correção exige uma revisão nova.";
/** Acima do limite do domínio e abaixo do da action: um texto longo demais volta com o motivo. */
export const FOLGA_DO_TEXTO = 5_000;

/** A mesma conferência do servidor, antes de abrir a confirmação. */
export function conferir<T>(ler: () => T): ResultadoDaAction<T> {
  try {
    return { ok: true, dados: ler() };
  } catch (erro) {
    if (erro instanceof ErroDeDominio) return { ok: false, erro: erro.dados };
    throw erro;
  }
}

type FormularioAberto = "DEVOLVER" | "RESSALVAS";

/**
 * Aprovar, devolver e publicar, com o que cada uma pergunta antes. `aoDecidir`: o que muda na tela depois; roda com o
 * botão ainda ocupado. O que está aberto guarda a decisão com que abriu: se outra pessoa decidir antes, a do servidor
 * some, e o texto digitado continua.
 */
export function useDecidir({
  projetoId,
  decisao,
  secundarias = false,
  aoDecidir,
}: {
  projetoId: string;
  decisao?: DecisaoNaTela;
  /** Quando a ação principal da tela é outra. */
  secundarias?: boolean;
  aoDecidir?: () => void;
}) {
  const router = useRouter();
  const [ocupada, iniciar] = useTransition();
  const [falha, setFalha] = useState<string | null>(null);
  const [formularioAberto, setFormulario] = useState<{ tipo: FormularioAberto; alvo: DecisaoNaTela } | null>(null);
  const [publicando, setPublicando] = useState<{ alvo: DecisaoNaTela; ressalvas: string | null } | null>(null);

  // O botão acionado some com a decisão, e o foco se perderia com ele.
  const estava = useRef(false);
  useEffect(() => {
    if (estava.current && !ocupada && document.activeElement === document.body) focoDeReserva()?.focus();
    estava.current = ocupada;
  }, [ocupada]);

  /** Se outra pessoa decidiu, a tela passa a mostrar a situação atual, e a mensagem continua à vista. */
  const enviar = async <T,>(resposta: Promise<ResultadoDaAction<T>>) => {
    const resultado = await explicar(resposta, "Esta revisão não existe mais ou você não tem mais acesso a ela.");
    if (!resultado.ok && resultado.erro.codigo === "CONFLITO") router.refresh();
    return resultado;
  };
  const concluir = (mensagem: string) => {
    toast.success(mensagem);
    setFormulario(null);
    setPublicando(null);
    if (aoDecidir) aoDecidir();
    else router.refresh();
  };
  const abrir = (tipo: FormularioAberto, alvo: DecisaoNaTela) => () => {
    setFalha(null);
    setFormulario({ tipo, alvo });
  };

  const aprovar = ({ submissaoId, rxx }: DecisaoNaTela) => () => {
    setFalha(null);
    iniciar(async () => {
      const resultado = await enviar(aprovarPedido({ projetoId, submissaoId: submissaoId! })).catch(() => null);
      iniciar(() => {
        if (resultado?.ok) return concluir(`${rxx} aprovada e compartilhada`);
        setFalha(resultado ? resultado.erro.mensagem : SEM_RESPOSTA);
      });
    });
  };

  const principal = secundarias ? "COMUM" : "PRINCIPAL";
  const acoes: AcaoDaBarra[] = decisao
    ? [
        { rotulo: "Aprovar", estado: decisao.acoes.aprovar, tipo: principal, aoAcionar: aprovar(decisao) },
        {
          rotulo: "Devolver",
          estado: decisao.acoes.devolver,
          tipo: "DESTRUTIVA",
          abreFormulario: true,
          aoAcionar: abrir("DEVOLVER", decisao),
        },
        {
          rotulo: "Publicar",
          estado: decisao.acoes.publicar,
          tipo: principal,
          aoAcionar: () => {
            setFalha(null);
            setPublicando({ alvo: decisao, ressalvas: null });
          },
        },
        {
          rotulo: "Publicar com ressalvas",
          estado: decisao.acoes.publicar,
          abreFormulario: true,
          aoAcionar: abrir("RESSALVAS", decisao),
        },
      ]
    : [];

  const fechar = () => setFormulario(null);
  const formulario = formularioAberto && (
    <FormularioDaDecisao
      key={formularioAberto.tipo}
      {...formularioAberto}
      falha={falha}
      devolver={(motivo) =>
        enviar(devolverPedido({ projetoId, submissaoId: formularioAberto.alvo.submissaoId!, motivo }))
      }
      aoDevolver={() => concluir(`${formularioAberto.alvo.rxx} devolvida`)}
      aoEscrever={(ressalvas) => {
        setFalha(null);
        setPublicando({ alvo: formularioAberto.alvo, ressalvas });
      }}
      aoDesistir={() => {
        setFalha(null);
        fechar();
      }}
    />
  );
  const dialogo = publicando && (
    <ConfirmacaoEmDialogo
      titulo={`Publicar a ${publicando.alvo.rxx}${publicando.ressalvas === null ? "" : " com ressalvas"}?`}
      rotulo={publicando.ressalvas === null ? "Publicar" : "Publicar com ressalvas"}
      confirmar={() => {
        const { alvo, ressalvas } = publicando;
        return enviar(publicarRevisao({ projetoId, documentoId: alvo.documentoId, revisaoId: alvo.revisaoId, ressalvas }));
      }}
      aoResponder={(resultado) => {
        if (resultado.ok) {
          return concluir(`${publicando.alvo.rxx} publicada${publicando.ressalvas === null ? "" : " com ressalvas"}`);
        }
        setPublicando(null);
        setFalha(resultado.erro.mensagem);
      }}
      aoFechar={() => setPublicando(null)}
    >
      <ConsequenciasDePublicar {...publicando} />
    </ConfirmacaoEmDialogo>
  );
  return { acoes, ocupada, falha: formularioAberto ? null : falha, formulario, dialogo, fechar };
}

function FormularioDaDecisao({
  tipo,
  alvo: { rxx, versao },
  falha,
  devolver,
  aoDevolver,
  aoEscrever,
  aoDesistir,
}: {
  tipo: FormularioAberto;
  alvo: DecisaoNaTela;
  /** A de publicar: o formulário já não espera nada quando ela chega. */
  falha: string | null;
  devolver: (motivo: string) => Promise<ResultadoDaAction<unknown>>;
  aoDevolver: () => void;
  aoEscrever: (ressalvas: string) => void;
  aoDesistir: () => void;
}) {
  if (tipo === "DEVOLVER") {
    return (
      <Confirmacao
        titulo={`Devolver a ${rxx}${versao ? ` ${versao}` : ""}`}
        rotulo="Devolver"
        destrutiva
        campos={
          <CampoDeTexto
            nome="motivo"
            rotulo="O que precisa ser corrigido"
            ajuda="Só a equipe da disciplina e a coordenação leem. Até 1.000 caracteres."
            maxLength={FOLGA_DO_TEXTO}
            required
          />
        }
        confirmar={({ motivo }) => devolver(motivo)}
        aoConcluir={aoDevolver}
        aoDesistir={aoDesistir}
      >
        A revisão continua em WIP e volta a receber arquivos.
      </Confirmacao>
    );
  }
  return (
    <Confirmacao
      titulo={`Publicar a ${rxx} com ressalvas`}
      falha={falha}
      rotulo="Publicar com ressalvas"
      campos={
        <CampoDeTexto
          nome="ressalvas"
          rotulo="Ressalvas"
          ajuda="Até 1.000 caracteres. Não pode ser alterado depois."
          maxLength={FOLGA_DO_TEXTO}
          required
        />
      }
      confirmar={async ({ ressalvas }) => conferir(() => lerRessalvas(ressalvas))}
      aoConcluir={aoEscrever}
      aoDesistir={aoDesistir}
    >
      O texto aparece junto da prancha para todos os que a veem, inclusive a obra e os leitores.
    </Confirmacao>
  );
}

function ConsequenciasDePublicar({ alvo, ressalvas }: { alvo: DecisaoNaTela; ressalvas: string | null }) {
  const arquivamento = descreverArquivamento(alvo);
  const totalApontamentos = alvo.apontamentosEmAberto?.length ?? 0;
  return (
    <>
      {ressalvas !== null && (
        <p className="max-h-32 overflow-auto rounded-lg bg-surface px-3 py-2 wrap-anywhere whitespace-pre-line">
          <span className="font-semibold">Ressalvas: </span>
          <bdi>{ressalvas}</bdi>
        </p>
      )}
      {alvo.maisNova && <Aviso>{descreverMaisNova(alvo.maisNova, alvo.rxx)}</Aviso>}
      {totalApontamentos > 0 && (
        <Aviso>
          Este documento tem {totalApontamentos}{" "}
          {totalApontamentos === 1 ? "apontamento em aberto" : "apontamentos em aberto"}. Isso não impede publicar.
        </Aviso>
      )}
      <p>
        {descreverQuemPassaAVer(alvo)} {arquivamento}
      </p>
      <p>{NAO_TEM_VOLTA}</p>
    </>
  );
}

/**
 * Alerta não bloqueante exibido na mesa de Aprovações (Pedidos e Publicar) e na página do documento
 * para quem decide, incluindo o destino agendado pela equipe quando em pedido.
 */
export function BlocoDeApontamentosNaDecisao({ decisao }: { decisao: DecisaoNaTela }) {
  const itens = decisao.apontamentosEmAberto;
  if (!itens || itens.length === 0) return null;
  return (
    <section
      aria-label="Apontamentos em aberto"
      className="grid gap-2 rounded-lg bg-status-wip-bg px-3 py-2.5 text-foreground"
    >
      <div className="grid gap-0.5">
        <h3 className="flex items-center gap-1.5 font-semibold text-status-wip-fg">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {`Apontamentos em aberto (${itens.length})`}
        </h3>
        <p className="text-xs text-status-wip-fg">
          Estes apontamentos não impedem aprovar nem publicar.
        </p>
      </div>
      <ul className="grid divide-y divide-status-wip-fg/20 border-t border-status-wip-fg/20 pt-1">
        {itens.map((item) => (
          <li key={item.id} className="grid gap-1 py-2 text-xs first:pt-1 last:pb-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <bdi className="font-semibold text-foreground wrap-anywhere">{item.titulo}</bdi>
              <ApontamentoStatusBadge status={item.status} />
              {item.visibilidade === "INTERNO" && <EtiquetaInterno />}
            </div>
            <p className="text-muted-foreground">
              <bdi>{item.pavimento}</bdi> · <bdi>{item.responsavelNome}</bdi> ·{" "}
              <span className={cn("tabular-nums", item.estaVencido && "font-semibold text-destructive")}>
                Prazo {item.prazoFormatado}
                {item.estaVencido && " (vencido)"}
              </span>
            </p>
            {item.destinoAgendadoTexto && (
              <p className="font-semibold text-primary">
                Destino ao aprovar: {item.destinoAgendadoTexto}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const AvisosDaDecisao = ({ decisao: { conteudoProprio, maisNova, rxx } }: { decisao: DecisaoNaTela }) => (
  <>
    {conteudoProprio && (
      <Aviso className="bg-selected text-foreground">
        <strong className="font-semibold">Este conteúdo é seu.</strong> Você pediu a aprovação ou enviou um dos arquivos. Pode
        decidir, e isso fica registrado.
      </Aviso>
    )}
    {maisNova && <Aviso>{descreverMaisNova(maisNova, rxx)}</Aviso>}
  </>
);

const Grupos = ({ grupos }: { grupos: readonly GrupoDePessoas[] }) => (
  <ul className="grid gap-0.5">
    {grupos.map(({ equipe, pessoas }) => (
      <li key={equipe ?? ""} className="wrap-anywhere">
        <span className="font-semibold">{equipe ?? "Fora das equipes"}:</span> {pessoas.join(", ")}
      </li>
    ))}
  </ul>
);

/** Antes de aprovar ou de publicar: devolver não muda o que ninguém vê. */
export function QuemPassaAVer({ decisao }: { decisao: DecisaoNaTela }) {
  const { tipo, rxx, passamAVer, deixamDeVer } = decisao;
  const arquivamento = descreverArquivamento(decisao);
  return (
    <section aria-label={`Quem passa a ver a ${rxx}`} className="grid gap-1">
      <h3 className="font-semibold">
        {tipo === "PEDIDO" ? "Se aprovar" : "Se publicar"}, passam a ver a {rxx}
      </h3>
      {passamAVer.length > 0 ? <Grupos grupos={passamAVer} /> : <p>Ninguém mais além de quem já a vê.</p>}
      {deixamDeVer.length > 0 && (
        <>
          <p className="font-semibold">Deixam de vê-la</p>
          <Grupos grupos={deixamDeVer} />
        </>
      )}
      {arquivamento && <p>{arquivamento}</p>}
    </section>
  );
}
