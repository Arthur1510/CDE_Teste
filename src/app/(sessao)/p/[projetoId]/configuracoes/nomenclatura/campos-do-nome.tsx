"use client";

import { cn } from "cn";
import { CircleX, GripVertical, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { GrupoDeCampos } from "@/components/domain/Formulario";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LIMITE_DE_CAMPOS_EXTRAS, NOMES_DOS_CAMPOS, SEPARADORES } from "@/core/domain/padrao-nomenclatura";
import { Aviso } from "../aviso";
import {
  AVISO_ANTES_DO_PRIMEIRO_ENVIO,
  AVISO_SEM_TIPO,
  EXPLICACOES,
  ID_DE_ADICIONAR,
  idDosAjustes,
  OPCIONAIS,
  type MudarRascunho,
  type CampoRemovivel,
} from "./campos";
import { nomeDoCampo, novaChave, usaTipo, type CampoNaTela, type Rascunho } from "./rascunho";
import { motivoParaNaoIncluir, type SituacaoDasTravas } from "./travas-na-tela";

const NOMES_DOS_SEPARADORES = { "-": "Hífen (-)", _: "Sublinhado (_)" } as const;
const idDoCampo = (chave: number) => `campo-${chave}`;

/** Onde cada uma costuma ficar: empresa e centro de custo antes da obra, o tipo depois da fase, o resto no fim. */
function posicaoHabitual(nova: CampoRemovivel, campos: readonly CampoNaTela[]): number {
  switch (nova) {
    case "EMPRESA":
    case "CENTRO_DE_CUSTO":
      return campos.findIndex(({ tipo }) => tipo === "OBRA");
    case "TIPO":
      return campos.findIndex(({ tipo }) => tipo === "FASE") + 1;
    default:
      return campos.length;
  }
}

/** O nome como ele é, em blocos: clicar abre os ajustes daquele campo, e arrastar muda a ordem. */
export function CamposDoNome({
  situacao,
  exemplos,
  aberto,
  comErro,
  aoAbrir,
  aoMudar,
}: {
  situacao: SituacaoDasTravas;
  exemplos: readonly string[];
  aberto: number;
  /** O campo do último erro: ele continua marcado enquanto se olha outro. */
  comErro?: number;
  aoAbrir: (chave: number) => void;
  aoMudar: MudarRascunho;
}) {
  const { campos } = situacao.rascunho;
  const [arrastado, setArrastado] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);
  const origem = campos.findIndex(({ chave }) => chave === arrastado);

  const soltar = (destino: number) => {
    if (arrastado === null) return;
    aoMudar(({ campos: atuais }) => {
      const movido = atuais.find(({ chave }) => chave === arrastado);
      if (!movido) return {};
      return { campos: atuais.filter((campo) => campo !== movido).toSpliced(destino, 0, movido) };
    });
    aoAbrir(arrastado);
  };
  const terminar = () => {
    setArrastado(null);
    setSobre(null);
  };

  return (
    <GrupoDeCampos emCartao nome="campos" rotulo="Campos do nome">
      <p className="mb-2 text-muted-foreground">
        Clique em um campo para ajustá-lo.<span className="max-md:hidden"> Arraste para mudar a ordem.</span>
      </p>
      <ol
        className="flex flex-wrap gap-2"
        // Na lista toda, e não em cada campo: soltar ao lado do último também o leva para o fim.
        onDragOver={(evento) => {
          if (arrastado !== null) evento.preventDefault();
        }}
        onDrop={(evento) => {
          evento.preventDefault();
          if (sobre !== null) soltar(sobre);
          terminar();
        }}
      >
        {campos.map((campo, indice) => (
          <li
            key={campo.chave}
            draggable
            onDragStart={(evento) => {
              // O Firefox só começa a arrastar quando há algum dado.
              evento.dataTransfer.setData("text/plain", nomeDoCampo(campo));
              evento.dataTransfer.effectAllowed = "move";
              setArrastado(campo.chave);
            }}
            onDragOver={() => {
              if (arrastado !== null) setSobre(indice);
            }}
            onDragEnd={terminar}
            className={cn(
              "relative flex max-w-full min-w-0 items-stretch rounded-lg border bg-card md:cursor-grab",
              campo.chave === aberto ? "border-primary bg-selected" : "border-input hover:bg-surface",
              campo.chave === comErro && "border-destructive",
              campo.chave === arrastado && "opacity-50",
            )}
          >
            {sobre === indice && origem !== indice && (
              <span
                aria-hidden
                className={cn("absolute inset-y-0 w-1 rounded bg-primary", origem < indice ? "-right-1.5" : "-left-1.5")}
              />
            )}
            <GripVertical aria-hidden className="ml-1 size-4 shrink-0 self-center text-muted-foreground max-md:hidden" />
            <button
              type="button"
              id={idDoCampo(campo.chave)}
              aria-current={campo.chave === aberto ? "true" : undefined}
              aria-controls={idDosAjustes(campo.chave)}
              onClick={() => aoAbrir(campo.chave)}
              className="flex min-h-13 min-w-0 flex-col-reverse justify-center rounded-lg px-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring md:cursor-pointer md:pl-1"
            >
              <span className="max-w-40 truncate text-xs text-muted-foreground">{nomeDoCampo(campo)}</span>{" "}
              <span
                className={cn("max-w-40 truncate font-mono", campo.chave === aberto ? "text-primary-strong" : "text-foreground")}
              >
                {exemplos[indice] || "—"}
              </span>
              {campo.chave === comErro && <span className="sr-only">, com erro</span>}
            </button>
            {campo.chave === comErro && (
              <CircleX aria-hidden className="mr-2 size-4 shrink-0 self-center text-destructive" />
            )}
          </li>
        ))}
      </ol>
      <div className="mt-2">
        <AdicionarCampo situacao={situacao} aoAbrir={aoAbrir} aoMudar={aoMudar} />
      </div>
      {!usaTipo({ campos }) && (
        <Aviso className="mt-2">{AVISO_SEM_TIPO}</Aviso>
      )}
      {!situacao.travas.campos && <Aviso className="mt-2">{AVISO_ANTES_DO_PRIMEIRO_ENVIO}</Aviso>}
    </GrupoDeCampos>
  );
}

export const Separador = ({ separador, aoMudar }: { separador: Rascunho["separador"]; aoMudar: MudarRascunho }) => (
  <GrupoDeCampos emCartao nome="separador" rotulo="Separador entre os campos">
    <div className="flex flex-wrap gap-x-6">
      {SEPARADORES.map((opcao) => (
        <label key={opcao} className="flex min-h-11 items-center gap-2 md:min-h-8">
          <input
            type="radio"
            name="opcao-de-separador"
            checked={separador === opcao}
            onChange={() => aoMudar(() => ({ separador: opcao }))}
            className="size-4.5 shrink-0 accent-primary"
          />
          {NOMES_DOS_SEPARADORES[opcao]}
        </label>
      ))}
    </div>
  </GrupoDeCampos>
);

/** Um só botão: o menu traz apenas o que ainda não está no nome. */
function AdicionarCampo({
  situacao,
  aoAbrir,
  aoMudar,
}: {
  situacao: SituacaoDasTravas;
  aoAbrir: (chave: number) => void;
  aoMudar: MudarRascunho;
}) {
  const { campos } = situacao.rascunho;
  const nova = useRef<number>(null);
  const cheio = campos.filter(({ tipo }) => tipo === "EXTRA").length >= LIMITE_DE_CAMPOS_EXTRAS;
  const semMaisExtras =
    motivoParaNaoIncluir("EXTRA", situacao) ?? (cheio ? `Limite de ${LIMITE_DE_CAMPOS_EXTRAS} campos extras.` : null);
  const disponiveis = OPCIONAIS.filter((opcional) => campos.every(({ tipo }) => tipo !== opcional));

  const adicionar = (tipo: CampoRemovivel) => {
    const chave = novaChave();
    aoMudar(({ campos: atuais }) => ({
      campos: atuais.toSpliced(posicaoHabitual(tipo, atuais), 0, { chave, tipo, nome: "", codigos: "", codigo: "" }),
    }));
    aoAbrir(chave);
    nova.current = chave;
  };

  /** Vai ao que falta preencher; se nada falta, ao campo que entrou. Sem escolha, volta ao botão. */
  const focoAoFechar = () => {
    const chave = nova.current;
    nova.current = null;
    if (chave === null) return true;
    const vazio = [...(document.getElementById(idDosAjustes(chave))?.querySelectorAll("input") ?? [])].find(
      ({ value }) => value === "",
    );
    return vazio ?? document.getElementById(idDoCampo(chave));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button id={ID_DE_ADICIONAR} variant="outline" className="h-11 justify-self-start md:h-10" />}
      >
        <Plus /> Adicionar campo
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-90 max-w-[calc(100vw-2rem)]" finalFocus={focoAoFechar}>
        {disponiveis.map((tipo) => {
          const motivo = motivoParaNaoIncluir(tipo, situacao);
          return (
            <ItemDoMenu
              key={tipo}
              nome={NOMES_DOS_CAMPOS[tipo]}
              explicacao={motivo ?? EXPLICACOES[tipo]}
              desabilitado={motivo !== null}
              aoEscolher={() => adicionar(tipo)}
            />
          );
        })}
        <ItemDoMenu
          nome="Campo extra"
          explicacao={semMaisExtras ?? EXPLICACOES.EXTRA}
          desabilitado={semMaisExtras !== null}
          aoEscolher={() => adicionar("EXTRA")}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ItemDoMenu = ({
  nome,
  explicacao,
  desabilitado,
  aoEscolher,
}: {
  nome: string;
  explicacao: string;
  desabilitado?: boolean;
  aoEscolher: () => void;
}) => (
  <DropdownMenuItem
    disabled={desabilitado}
    onClick={aoEscolher}
    // Desabilitado, a explicação é o motivo: esmaecida como de costume, ficaria ilegível.
    className="min-h-11 flex-col items-start gap-0 px-2 py-2 data-disabled:opacity-100"
  >
    <span className={cn("font-semibold", desabilitado && "text-muted-foreground")}>{nome}</span>{" "}
    <span className="text-xs text-muted-foreground">{explicacao}</span>
  </DropdownMenuItem>
);
