"use client";

import { cn } from "cn";
import { Check, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import { memo, useId, useState, type ComponentProps, type Dispatch, type MouseEvent, type ReactNode } from "react";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { CampoDoEnvio, OpcaoDoCampo } from "@/core/use-cases/preparar-envio";
import { podeCorrigir, podeRemover, valorDoCampo, type EventoDoLote, type LinhaDoLote } from "./lote";

export interface PropriedadesDaCelula {
  readonly linha: LinhaDoLote;
  /** A que aparece na tela e nas mensagens do servidor. */
  readonly numero: number;
  readonly despachar: Dispatch<EventoDoLote>;
}

const mensagemDoCampo = ({ conferida }: LinhaDoLote, campo: string) => {
  const mensagem = conferida?.problemas.find((problema) => problema.campo === campo)?.mensagem;
  return mensagem && semInverterDirecao(mensagem);
};

const Mensagem = ({ className, ...propriedades }: ComponentProps<"p">) => (
  <p className={cn("text-xs text-validation-error-fg wrap-anywhere", className)} {...propriedades} />
);

export const CelulaDoArquivo = memo(function CelulaDoArquivo({ linha, numero }: Omit<PropriedadesDaCelula, "despachar">) {
  const { nome, conferida, etapa } = linha;
  // O que não está em uma coluna: vale para o arquivo inteiro, e a saída é removê-lo.
  const doArquivo = ["FORMATO", "TAMANHO", "NOME"].flatMap((campo) => mensagemDoCampo(linha, campo) ?? []);
  const mudouDeNome = conferida?.nomeFinal && conferida.nomeFinal !== nome && etapa.nome !== "CONFERINDO";
  return (
    <div className="grid grid-cols-[1.75rem_1fr] md:min-w-60">
      <span className="text-xs/6 text-muted-foreground tabular-nums">
        <span className="sr-only">Linha </span>
        {numero}
      </span>
      <div className="grid min-w-0 gap-0.5">
        <bdi className="font-mono text-xs/6 wrap-anywhere">{semInverterDirecao(nome)}</bdi>
        {mudouDeNome && (
          <p className="text-xs text-muted-foreground">
            Vai como <span className="font-mono wrap-anywhere">{semInverterDirecao(conferida.nomeFinal)}</span>
          </p>
        )}
        <div id={idDosProblemas(linha)} className="grid gap-0.5 empty:hidden">
          {doArquivo.map((mensagem) => (
            <Mensagem key={mensagem}>{mensagem}</Mensagem>
          ))}
        </div>
        {conferida?.avisos.map((aviso) => (
          <p key={aviso} className="flex gap-1.5 text-xs text-status-wip-fg">
            <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {aviso}
          </p>
        ))}
      </div>
    </div>
  );
});

const idDosProblemas = ({ id }: LinhaDoLote) => `problemas-da-linha-${id}`;

/** Quem envia já mudou este campo: ele continua aberto, para o foco não se perder e a escolha poder ser refeita. */
const jaCorrigido = ({ correcoes, titulo }: LinhaDoLote, campo: string) =>
  campo === "TITULO" ? titulo !== "" : campo in correcoes;

export const CelulaDoCampo = memo(function CelulaDoCampo({
  campo,
  linha,
  numero,
  despachar,
}: PropriedadesDaCelula & { campo: CampoDoEnvio }) {
  const id = useId();
  const { chave, nome, opcoes } = campo;
  if (!linha.conferida) return <SemLeitura linha={linha} />;

  const mensagem = mensagemDoCampo(linha, chave);
  const valor = semInverterDirecao(valorDoCampo(linha, chave));
  if (!podeCorrigir(linha) || (!mensagem && !jaCorrigido(linha, chave))) {
    const significado = linha.conferida.campos.find((lido) => lido.chave === chave)?.significado;
    return (
      <>
        <span title={significado ?? undefined} className={cn("wrap-anywhere", chave === "REVISAO" && "font-mono")}>
          {valor}
        </span>
        {mensagem && <Mensagem>{mensagem}</Mensagem>}
      </>
    );
  }

  const controle = {
    "aria-label": `${nome} da linha ${numero}`,
    "aria-invalid": mensagem ? true : undefined,
    "aria-describedby": mensagem && id,
  };
  const corrigir = (novo: string) => despachar({ tipo: "CORRIGIDA", id: linha.id, campo: chave, valor: novo });
  return (
    <Corrigivel mensagem={mensagem} id={id} largura={opcoes ? "md:w-27" : chave === "DESCRICAO" ? "md:w-32" : "md:w-20"}>
      {opcoes ? (
        <Selecao valor={valor} opcoes={opcoesDaLinha(campo, linha)} aoEscolher={corrigir} {...controle} />
      ) : (
        <Texto valor={valor} aoConcluir={corrigir} {...controle} />
      )}
    </Corrigivel>
  );
});

/** Só as fases que a disciplina da linha prevê; sem uma disciplina reconhecida, as de todas. */
function opcoesDaLinha({ opcoes }: CampoDoEnvio, linha: LinhaDoLote): readonly OpcaoDoCampo[] {
  const disciplina = valorDoCampo(linha, "DISCIPLINA");
  const previstas = opcoes!.filter(({ disciplinas }) => !disciplinas || disciplinas.includes(disciplina));
  return previstas.length > 0 ? previstas : opcoes!;
}

const Corrigivel = ({
  mensagem,
  id,
  largura,
  children,
}: {
  mensagem?: string;
  id: string;
  largura: string;
  children: ReactNode;
}) => (
  <div className={cn("grid gap-1", largura)}>
    {children}
    {mensagem && <Mensagem id={id}>{mensagem}</Mensagem>}
  </div>
);

const SemLeitura = ({ linha }: { linha: LinhaDoLote }) =>
  linha.etapa.nome === "CONFERINDO" ? <Skeleton className="h-4 w-12 max-md:inline-block" /> : <span aria-hidden>—</span>;

function Selecao({
  valor,
  opcoes,
  aoEscolher,
  ...controle
}: {
  valor: string;
  opcoes: readonly OpcaoDoCampo[];
  aoEscolher: (valor: string) => void;
} & Omit<ComponentProps<typeof NativeSelect>, "size" | "value" | "onChange">) {
  return (
    <NativeSelect
      value={opcoes.some((opcao) => opcao.valor === valor) ? valor : ""}
      onChange={({ target }) => aoEscolher(target.value)}
      className="w-full max-md:[&_select]:h-11 max-md:[&_select]:text-base"
      {...controle}
    >
      <NativeSelectOption value="" disabled>
        Escolher
      </NativeSelectOption>
      {opcoes.map(({ valor: codigo, nome }) => (
        <NativeSelectOption key={codigo} value={codigo}>
          {nome ? `${codigo} · ${nome}` : codigo}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Abaixo do limite da action: um texto colado por engano volta com o motivo, em vez de derrubar o lote. */
const TAMANHO_MAXIMO_DIGITADO = 500;

/** Só avisa ao sair do campo ou com Enter: cada aviso confere o lote inteiro no servidor. */
function Texto({
  valor,
  aoConcluir,
  ...controle
}: { valor: string; aoConcluir: (valor: string) => void } & Omit<ComponentProps<typeof Input>, "value">) {
  const [digitado, setDigitado] = useState<string | null>(null);
  const concluir = () => {
    if (digitado !== null && digitado !== valor) aoConcluir(digitado);
    setDigitado(null);
  };
  return (
    <Input
      value={digitado ?? valor}
      onChange={({ target }) => setDigitado(target.value)}
      onBlur={concluir}
      onKeyDown={({ key }) => key === "Enter" && concluir()}
      maxLength={TAMANHO_MAXIMO_DIGITADO}
      autoComplete="off"
      spellCheck={false}
      className="max-md:h-11"
      {...controle}
    />
  );
}

/** A descrição, se o nome a traz; senão, um campo livre e opcional. */
export const CelulaDoTitulo = memo(function CelulaDoTitulo({
  descricao,
  ...propriedades
}: PropriedadesDaCelula & {
  /** Nula se o padrão de nomes não tem este campo. */
  descricao: CampoDoEnvio | null;
}) {
  const id = useId();
  const { linha, numero, despachar } = propriedades;
  const { conferida, titulo } = linha;
  if (!conferida) return <SemLeitura linha={linha} />;

  const noNome = descricao && (valorDoCampo(linha, "DESCRICAO") !== "" || jaCorrigido(linha, "DESCRICAO"));
  if (noNome) return <CelulaDoCampo campo={descricao} {...propriedades} />;
  if (!podeCorrigir(linha)) return <bdi className="wrap-anywhere">{semInverterDirecao(conferida.titulo ?? titulo)}</bdi>;

  const mensagem = mensagemDoCampo(linha, "TITULO");
  return (
    <div className="grid gap-1 md:w-32">
      <Texto
        valor={semInverterDirecao(titulo)}
        aoConcluir={(novo) => despachar({ tipo: "CORRIGIDA", id: linha.id, campo: "TITULO", valor: novo })}
        placeholder={titulo === "" && conferida.titulo ? conferida.titulo : "Opcional"}
        aria-label={`Título da linha ${numero}, opcional`}
        aria-invalid={mensagem ? true : undefined}
        aria-describedby={mensagem && id}
      />
      {mensagem && <Mensagem id={id}>{mensagem}</Mensagem>}
    </div>
  );
});

const TONS = {
  bom: "bg-status-publicado-bg text-status-publicado-fg",
  erro: "bg-validation-error-bg text-validation-error-fg",
  neutro: "bg-status-arquivado-bg text-status-arquivado-fg",
} as const;

const Etiqueta = ({ tom, Icone, children }: { tom: keyof typeof TONS; Icone: LucideIcon; children: ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold whitespace-nowrap", TONS[tom])}>
    <Icone aria-hidden className="size-3.5" />
    {children}
  </span>
);

const NaFila = () => (
  <Etiqueta tom="neutro" Icone={Clock}>
    Na fila
  </Etiqueta>
);

/** Os nomes das colunas com problema: em janelas estreitas, a rolagem pode esconder alguma. */
function colunasACorrigir({ conferida }: LinhaDoLote): string {
  const comProblema = new Set<string>(conferida?.problemas.map(({ campo }) => campo));
  const doNome = conferida?.campos.filter(({ chave }) => chave !== "DESCRICAO" && comProblema.has(chave)) ?? [];
  const noTitulo = comProblema.has("TITULO") || comProblema.has("DESCRICAO");
  return [...doNome.map(({ nome }) => nome), ...(noTitulo ? ["Título"] : [])].join(", ");
}

/** O foco sairia da página junto com o botão acionado: ele passa antes ao de remover, que fica na linha. */
const passarFocoAoRemover = ({ currentTarget }: MouseEvent) =>
  currentTarget.closest("tr")?.querySelector<HTMLElement>("[data-remover]")?.focus();

export const CelulaDaSituacao = memo(function CelulaDaSituacao({ linha, numero, despachar }: PropriedadesDaCelula) {
  const { etapa } = linha;
  switch (etapa.nome) {
    case "CONFERINDO":
      return etapa.naFila ? <NaFila /> : <span className="text-muted-foreground">Conferindo…</span>;
    case "COM_PROBLEMA":
      return (
        <div className="grid justify-items-start gap-1 md:w-24">
          <Etiqueta tom="erro" Icone={TriangleAlert}>
            Corrigir
          </Etiqueta>
          <span className="text-xs text-muted-foreground max-md:hidden">{colunasACorrigir(linha)}</span>
        </div>
      );
    case "PRONTA":
      return etapa.naFila ? (
        <NaFila />
      ) : (
        <Etiqueta tom="bom" Icone={Check}>
          Pronto
        </Etiqueta>
      );
    case "CALCULANDO_HASH":
      return <span className="text-muted-foreground">Preparando…</span>;
    case "ENVIANDO":
      return <Progresso percentual={etapa.percentual} rotulo={`Envio da linha ${numero}`} />;
    case "CONFIRMANDO":
      return <span className="text-muted-foreground">Confirmando…</span>;
    case "CONCLUIDA": {
      const { numero: revisao, versaoInterna } = etapa.confirmado;
      return (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <Etiqueta tom="bom" Icone={Check}>
            Enviado
          </Etiqueta>
          <span className="font-mono text-xs">
            {codigoDaRevisao(revisao)} v{versaoInterna}
          </span>
        </span>
      );
    }
    case "COM_FALHA":
      return (
        <div className="grid justify-items-start gap-1 md:w-44">
          <Etiqueta tom="erro" Icone={TriangleAlert}>
            Não enviado
          </Etiqueta>
          <Mensagem>{semInverterDirecao(etapa.mensagem)}</Mensagem>
          <Button
            variant="outline"
            aria-label={`Tentar de novo, linha ${numero}`}
            onClick={(clique) => {
              passarFocoAoRemover(clique);
              despachar({ tipo: "TENTADA_DE_NOVO", id: linha.id });
            }}
            className="max-md:h-11"
          >
            Tentar de novo
          </Button>
        </div>
      );
  }
});

const Progresso = ({ percentual, rotulo }: { percentual: number; rotulo: string }) => (
  <div className="grid gap-1 md:w-32">
    <span className="tabular-nums">Enviando {percentual}%</span>
    <div
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentual}
      className="h-1.5 overflow-hidden rounded-sm bg-divider"
    >
      <div className="h-full bg-primary" style={{ width: `${percentual}%` }} />
    </div>
  </div>
);

export const focarAreaDeSoltar = () =>
  document.querySelector<HTMLElement>("[data-slot=file-dropzone] button")?.focus();

function passarFocoAdiante({ currentTarget }: MouseEvent) {
  const linha = currentTarget.closest("tr");
  const proximo = [linha?.nextElementSibling, linha?.previousElementSibling]
    .map((vizinha) => vizinha?.querySelector<HTMLElement>("[data-remover]"))
    .find((botao) => botao);
  if (proximo) proximo.focus();
  else focarAreaDeSoltar();
}

export const CelulaDeRemover = memo(function CelulaDeRemover({ linha, numero, despachar }: PropriedadesDaCelula) {
  // Concluída, "Remover" pareceria apagar o arquivo do projeto. O espaço fica, porque a coluna é fixa.
  if (linha.etapa.nome === "CONCLUIDA") return <span className="block md:w-20" />;
  return (
    <Button
      data-remover
      variant="ghost"
      disabled={!podeRemover(linha)}
      focusableWhenDisabled
      aria-label={`Remover linha ${numero}`}
      aria-describedby={idDosProblemas(linha)}
      onClick={(clique) => {
        passarFocoAdiante(clique);
        despachar({ tipo: "REMOVIDA", id: linha.id });
      }}
      className="px-2 text-primary data-disabled:opacity-50 max-md:-mx-2 max-md:h-11 md:w-20"
    >
      Remover
    </Button>
  );
});
