"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { Campo, CampoDeSelecao, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel, RodapeDoPainel } from "@/components/domain/InspectorPanel";
import { nomeDoEstado } from "@/components/domain/RevisionStatusBadge";
import { useFocoEmprestado } from "@/components/hooks/use-foco-emprestado";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { criarSubpasta, excluirSubpasta, moverDocumento, moverSubpasta, renomearSubpasta } from "./actions";
import type { DestinoNaTela, PastaAberta } from "./tela";

/** "Não encontrado", sozinho, não diria a quem acabou de clicar o que não foi encontrado. */
export async function explicar<T>(resposta: Promise<ResultadoDaAction<T>>, naoEncontrado: string): Promise<ResultadoDaAction<T>> {
  const resultado = await resposta;
  if (resultado.ok || resultado.erro.codigo !== "NAO_ENCONTRADO") return resultado;
  return { ok: false, erro: { ...resultado.erro, mensagem: naoEncontrado } };
}

const PASTA_SUMIU = "Esta pasta não existe mais ou você não tem mais acesso a ela.";

interface PessoaAfetada {
  readonly nome: string;
  readonly equipe: string | null;
  readonly estados: readonly EstadoDaRevisao[];
}
interface QuemMudou {
  readonly ganham: readonly PessoaAfetada[];
  readonly perdem: readonly PessoaAfetada[];
}

export interface MudancaExibida extends QuemMudou {
  readonly titulo: string;
}

const EM_LISTA = new Intl.ListFormat("pt-BR", { type: "conjunction" });

const descrever = ({ nome, equipe, estados }: PessoaAfetada) =>
  `${semInverterDirecao(nome)}${equipe ? ` (${semInverterDirecao(equipe)})` : ""}: ${EM_LISTA.format(estados.map(nomeDoEstado))}`;

const NINGUEM = "Ninguém passou a ver nem deixou de ver.";

/** Quando o painel já foi fechado: fica até a pessoa fechar, como o aviso que apareceria nele. */
function avisarForaDoPainel({ titulo, ganham, perdem }: MudancaExibida) {
  const partes = [
    ganham.length > 0 && `Passam a ver: ${ganham.map(descrever).join("; ")}.`,
    perdem.length > 0 && `Deixam de ver: ${perdem.map(descrever).join("; ")}.`,
  ].filter((parte) => parte !== false);
  toast.success(titulo, { description: partes.join(" ") || NINGUEM, duration: Infinity, closeButton: true });
}

const Pessoas = ({ titulo, pessoas }: { titulo: string; pessoas: readonly PessoaAfetada[] }) =>
  pessoas.length > 0 && (
    <div className="grid gap-1">
      <p className="font-semibold">{titulo}</p>
      <ul className="grid gap-1">
        {pessoas.map((pessoa, indice) => (
          <li key={indice} className="wrap-anywhere">
            {descrever(pessoa)}
          </li>
        ))}
      </ul>
    </div>
  );

function Mudanca({ mudanca: { titulo, ganham, perdem }, aoDispensar }: { mudanca: MudancaExibida; aoDispensar: () => void }) {
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  return (
    <>
      <h3 ref={cabecalho} tabIndex={-1} className="font-bold outline-none wrap-anywhere">
        {titulo}
      </h3>
      {ganham.length + perdem.length === 0 && <p>{NINGUEM}</p>}
      <Pessoas titulo="Passam a ver" pessoas={ganham} />
      <Pessoas titulo="Deixam de ver" pessoas={perdem} />
      <Button variant="outline" onClick={aoDispensar} className="justify-self-start max-md:h-11">
        Entendi
      </Button>
    </>
  );
}

/** Fica até a pessoa dispensar. A região já está na página antes do aviso: sem isso, leitores de tela não o anunciam. */
export const AvisoDeAcesso = ({ mudanca, aoDispensar }: { mudanca: MudancaExibida | null; aoDispensar: () => void }) => (
  <div role="status" className={mudanca ? "grid gap-3 rounded-lg bg-selected p-4" : "sr-only"}>
    {mudanca && <Mudanca mudanca={mudanca} aoDispensar={aoDispensar} />}
  </div>
);

/** Se a pessoa foi para outro lugar enquanto o servidor respondia, a tela não a traz de volta. */
function useAindaAberto() {
  const aberto = useRef(true);
  useEffect(() => {
    aberto.current = true;
    return () => void (aberto.current = false);
  }, []);
  return aberto;
}

const DIRETO_NA_FASE = "fase";

function FormularioDeMover({
  destinos,
  secundario,
  mover,
  aoMover,
}: {
  destinos: readonly DestinoNaTela[];
  secundario?: boolean;
  mover: (destinoId: string | null) => Promise<ResultadoDaAction<QuemMudou>>;
  aoMover: (mudanca: MudancaExibida) => void;
}) {
  return (
    <Formulario
      rotulo="Mover"
      secundario={secundario}
      enviar={async ({ destino: valor }): Promise<ResultadoDaAction<MudancaExibida>> => {
        const destino = destinos.find(({ id }) => (id ?? DIRETO_NA_FASE) === valor);
        if (!destino) {
          return { ok: false, erro: { codigo: "INVALIDO", mensagem: "Escolha para onde mover.", campo: "destino" } };
        }
        const resultado = await mover(destino.id);
        return resultado.ok ? { ok: true, dados: { ...resultado.dados, titulo: `Movido para ${destino.nome}` } } : resultado;
      }}
      aoConcluir={aoMover}
    >
      <CampoDeSelecao
        // Depois de mover, os lugares são outros, e a escolha recomeça.
        key={destinos.map(({ id }) => id).join()}
        nome="destino"
        rotulo="Novo lugar"
        ajuda="Quem vê muda com o lugar. Depois de mover, a tela diz quem passou a ver e quem deixou de ver."
        defaultValue=""
        required
      >
        <NativeSelectOption value="">Escolha</NativeSelectOption>
        {destinos.map(({ id, nome }) => (
          <NativeSelectOption key={id} value={id ?? DIRETO_NA_FASE}>
            {nome}
          </NativeSelectOption>
        ))}
      </CampoDeSelecao>
    </Formulario>
  );
}

export function MoverDocumento({
  projetoId,
  documentoId,
  destinos,
  aoVoltar,
  aoMover,
}: {
  projetoId: string;
  documentoId: string;
  destinos: readonly DestinoNaTela[];
  aoVoltar: () => void;
  aoMover: (mudanca: MudancaExibida) => void;
}) {
  const id = useId();
  const cabecalho = useFocoEmprestado<HTMLHeadingElement>();
  const aberto = useAindaAberto();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h3 id={id} ref={cabecalho} tabIndex={-1} className="text-base font-bold outline-none">
        Mover o documento
      </h3>
      <FormularioDeMover
        secundario
        destinos={destinos}
        mover={(destinoId) =>
          explicar(
            moverDocumento({ projetoId, documentoId, destinoId }),
            "O documento ou o lugar escolhido não existe mais, ou você não tem mais acesso a ele.",
          )
        }
        aoMover={(mudanca) => {
          if (aberto.current) return aoMover(mudanca);
          avisarForaDoPainel(mudanca);
        }}
      />
      <Button variant="outline" onClick={aoVoltar} className="h-11 md:h-10 md:justify-self-start">
        Voltar
      </Button>
    </section>
  );
}

export function NovaSubpasta({
  projetoId,
  pasta: { caminho, lugar },
  aoCriar,
  aoFechar,
}: {
  projetoId: string;
  pasta: PastaAberta;
  aoCriar: () => void;
  aoFechar: () => void;
}) {
  const aberto = useAindaAberto();
  return (
    <InspectorPanel titulo="Nova subpasta" aoFechar={aoFechar}>
      <Formulario
        rotulo="Criar subpasta"
        enviar={({ nome }) =>
          explicar(
            criarSubpasta({
              projetoId,
              disciplinaId: lugar.disciplinaId,
              // Só a fase e o que está dentro dela permitem criar.
              fase: lugar.fase!,
              maeId: lugar.pastaId,
              nome,
            }),
            PASTA_SUMIU,
          )
        }
        aoConcluir={() => {
          toast.success("Subpasta criada");
          if (aberto.current) aoCriar();
        }}
      >
        <Campo nome="nome" rotulo="Nome" ajuda={`Dentro de ${caminho}.`} autoComplete="off" required />
      </Formulario>
    </InspectorPanel>
  );
}

const Secao = ({ titulo, children }: { titulo: string; children: ReactNode }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 border-t border-divider pt-4">
      <h3 id={id} className="text-base font-bold">
        {titulo}
      </h3>
      {children}
    </section>
  );
};

export function EditarSubpasta({
  projetoId,
  pasta: { nome, lugar, acoes, destinos },
  mudanca,
  aoRenomear,
  aoMover,
  aoDispensar,
  aoExcluir,
  aoFechar,
}: {
  projetoId: string;
  pasta: PastaAberta;
  mudanca: MudancaExibida | null;
  aoRenomear: () => void;
  aoMover: (mudanca: MudancaExibida) => void;
  aoDispensar: () => void;
  aoExcluir: () => void;
  aoFechar: () => void;
}) {
  const [excluindo, setExcluindo] = useState(false);
  const aberto = useAindaAberto();
  const { renomear, mover, excluir } = acoes;
  const desta = { projetoId, pastaId: lugar.pastaId! };
  return (
    <InspectorPanel titulo={nome} aoFechar={aoFechar}>
      <AvisoDeAcesso mudanca={mudanca} aoDispensar={aoDispensar} />
      {renomear && (
        <Formulario
          rotulo="Salvar nome"
          enviar={(valores) => explicar(renomearSubpasta({ ...desta, nome: valores.nome }), PASTA_SUMIU)}
          aoConcluir={() => {
            toast.success("Nome salvo");
            if (aberto.current) aoRenomear();
          }}
        >
          <Campo nome="nome" rotulo="Nome" autoComplete="off" defaultValue={nome} required />
        </Formulario>
      )}
      {mover && (
        <Secao titulo="Mover a subpasta">
          {mover.motivoDoBloqueio === null ? (
            <FormularioDeMover
              destinos={destinos}
              secundario
              mover={(destinoId) =>
                explicar(
                  moverSubpasta({ ...desta, destinoId }),
                  "A subpasta ou o lugar escolhido não existe mais, ou você não tem mais acesso a ele.",
                )
              }
              aoMover={(feita) => {
                if (aberto.current) return aoMover(feita);
                avisarForaDoPainel(feita);
              }}
            />
          ) : (
            <ActionBar acoes={[{ rotulo: "Mover", estado: mover, aoAcionar: () => undefined }]} />
          )}
        </Secao>
      )}
      {excluir && (
        <RodapeDoPainel>
          <ActionBar
            acoes={[
              { rotulo: "Excluir subpasta", estado: excluir, tipo: "DESTRUTIVA", aoAcionar: () => setExcluindo(true) },
            ]}
          />
          {excluindo && (
            <Confirmacao
              titulo={`Excluir a subpasta ${nome}?`}
              rotulo="Excluir"
              destrutiva
              confirmar={() => explicar(excluirSubpasta(desta), PASTA_SUMIU)}
              aoConcluir={() => {
                toast.success("Subpasta excluída");
                if (aberto.current) aoExcluir();
              }}
              aoDesistir={() => setExcluindo(false)}
            >
              Ela está vazia. Os acessos liberados nela deixam de valer.
            </Confirmacao>
          )}
        </RodapeDoPainel>
      )}
    </InspectorPanel>
  );
}
