"use client";

import { cn } from "cn";
import { Check, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import {
  memo,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type MouseEvent,
  type ReactNode,
} from "react";
import { AVISO_DE_QUEM_LERA, semInverterDirecao } from "@/components/lib/texto-exibido";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import type { OpcaoDeRevisao } from "@/core/domain/envio";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { CampoDoEnvio, OpcaoDoCampo } from "@/core/use-cases/preparar-envio";
import {
  jaExiste,
  opcaoEscolhida,
  podeCorrigir,
  podeRemover,
  valorDoCampo,
  type EventoDoLote,
  type LinhaDoLote,
  type PedidoDeAprovacao,
} from "./lote";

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
    <div className="grid grid-cols-[1.75rem_1fr] md:min-w-48 md:grid-cols-[1.5rem_auto]">
      <span className="text-xs/6 text-muted-foreground tabular-nums">
        <span className="sr-only">Linha </span>
        {numero}
      </span>
      <div className="grid min-w-0 gap-0.5 md:min-w-auto">
        {/* A coluna cede ao código a largura dele: quebrado no meio, não se reconhece. Um nome com espaços não é um código. */}
        <bdi className={cn("font-mono text-xs/6 wrap-anywhere", !/\s/.test(nome) && "md:w-max md:max-w-80")}>{semInverterDirecao(nome)}</bdi>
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
  const revisoes = chave === "REVISAO" ? revisoesAEscolher(linha) : null;
  if (!podeCorrigir(linha) || (!mensagem && !revisoes && !jaCorrigido(linha, chave))) {
    const significado = linha.conferida.campos.find((lido) => lido.chave === chave)?.significado;
    return (
      <>
        <span title={significado ?? undefined} className={cn(chave === "DESCRICAO" ? "wrap-anywhere" : "wrap-break-word", chave === "REVISAO" && "font-mono")}>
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
  const aEscolher = revisoes ?? (opcoes && opcoesDaLinha(campo, linha).map(descreverOpcao));
  // Por corrigir, a revisão só diz "Escolher", e a linha pode ter todos os outros campos abertos.
  const comOpcoes = revisoes && !mensagem ? "md:w-52" : "md:w-27";
  const largura = aEscolher ? comOpcoes : chave === "DESCRICAO" ? "md:w-32" : "md:w-20";
  return (
    <Corrigivel mensagem={mensagem} id={id} largura={largura}>
      {aEscolher ? (
        <Selecao valor={valor} opcoes={aEscolher} aoEscolher={corrigir} {...controle} />
      ) : (
        <Texto valor={valor} aoConcluir={corrigir} {...controle} />
      )}
    </Corrigivel>
  );
});

interface Escolha {
  readonly valor: string;
  readonly rotulo: string;
}

const descreverOpcao = ({ valor, nome }: OpcaoDoCampo): Escolha => ({ valor, rotulo: nome ? `${valor} · ${nome}` : valor });

function descreverRevisao({ rxx, efeito }: OpcaoDeRevisao): Escolha {
  switch (efeito.tipo) {
    case "NOVA_VERSAO":
      return { valor: rxx, rotulo: `${rxx}, nova versão (v${efeito.versao})` };
    case "COMPLETA_VERSAO":
      return { valor: rxx, rotulo: `${rxx}, completa a v${efeito.versao}` };
    default:
      return { valor: rxx, rotulo: `${rxx}, revisão nova` };
  }
}

/** Só há escolha se o documento tem uma revisão em WIP: sem ela, o próximo número é o único aceito. */
function revisoesAEscolher({ conferida }: LinhaDoLote): readonly Escolha[] | null {
  const opcoes = conferida?.opcoesDeRevisao ?? [];
  return opcoes.length > 1 ? opcoes.map(descreverRevisao) : null;
}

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
}) => {
  const grupo = useRef<HTMLDivElement>(null);
  const comFoco = useRef(false);
  // Corrigir a revisão pode trocar o texto pelas opções dela, e o foco sairia da página com o controle antigo.
  useLayoutEffect(() => {
    if (comFoco.current && document.activeElement === document.body) {
      grupo.current?.querySelector<HTMLElement>("select, input")?.focus();
    }
  });
  return (
    <div
      ref={grupo}
      onFocus={() => {
        comFoco.current = true;
      }}
      onBlur={() => {
        comFoco.current = false;
      }}
      className={cn("grid gap-1", largura)}
    >
      {children}
      {mensagem && <Mensagem id={id}>{mensagem}</Mensagem>}
    </div>
  );
};

const SemLeitura = ({ linha }: { linha: LinhaDoLote }) =>
  linha.etapa.nome === "CONFERINDO" ? <Skeleton className="h-4 w-12 max-md:inline-block" /> : <span aria-hidden>—</span>;

function Selecao({
  valor,
  opcoes,
  aoEscolher,
  ...controle
}: {
  valor: string;
  opcoes: readonly Escolha[];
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
      {opcoes.map(({ valor: codigo, rotulo }) => (
        <NativeSelectOption key={codigo} value={codigo}>
          {rotulo}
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

/** O título e, se o documento já existe, o que mudou nele: os dois são lidos juntos, e uma coluna a mais não caberia. */
export const CelulaDoTitulo = memo(function CelulaDoTitulo(propriedades: PropriedadesDoTitulo) {
  return (
    <div className="grid gap-2">
      <Titulo {...propriedades} />
      <OQueMudou {...propriedades} />
    </div>
  );
});

type PropriedadesDoTitulo = PropriedadesDaCelula & {
  /** O que mudou acompanha o pedido de aprovação, e deixa de ser só da equipe. */
  readonly vaiNoPedido: boolean;
  /** Nula se o padrão de nomes não tem este campo. */
  readonly descricao: CampoDoEnvio | null;
};

function OQueMudou({ linha, numero, despachar, vaiNoPedido }: PropriedadesDoTitulo) {
  const id = useId();
  const { conferida, oQueMudou } = linha;
  const mensagem = mensagemDoCampo(linha, "O_QUE_MUDOU");
  const aberto = podeCorrigir(linha);
  if (!conferida || (oQueMudou === "" && !(aberto && jaExiste(linha)))) return null;
  return (
    <div className="grid gap-1 md:min-w-36">
      <label htmlFor={`${id}-campo`} className="text-xs font-semibold">
        O que mudou<span className="sr-only"> na linha {numero}, opcional</span>
      </label>
      {aberto ? (
        <Texto
          id={`${id}-campo`}
          valor={semInverterDirecao(oQueMudou)}
          aoConcluir={(novo) => despachar({ tipo: "CORRIGIDA", id: linha.id, campo: "O_QUE_MUDOU", valor: novo })}
          placeholder="Opcional"
          spellCheck
          aria-invalid={mensagem ? true : undefined}
          aria-describedby={[mensagem && id, vaiNoPedido && `${id}-aviso`].filter(Boolean).join(" ") || undefined}
        />
      ) : (
        <bdi className="wrap-anywhere">{semInverterDirecao(oQueMudou)}</bdi>
      )}
      {aberto && vaiNoPedido && (
        <p id={`${id}-aviso`} className="text-xs text-muted-foreground">
          {AVISO_DE_QUEM_LERA}
        </p>
      )}
      {mensagem && <Mensagem id={id}>{mensagem}</Mensagem>}
    </div>
  );
}

/** A descrição, se o nome a traz; senão, um campo livre e opcional. */
function Titulo({ descricao, ...propriedades }: PropriedadesDoTitulo) {
  const id = useId();
  const { linha, numero, despachar } = propriedades;
  const { conferida, titulo } = linha;
  if (!conferida) return <SemLeitura linha={linha} />;

  const noNome = descricao && (valorDoCampo(linha, "DESCRICAO") !== "" || jaCorrigido(linha, "DESCRICAO"));
  if (noNome) return <CelulaDoCampo campo={descricao} {...propriedades} />;
  if (!podeCorrigir(linha)) return <bdi className="wrap-anywhere">{semInverterDirecao(conferida.titulo ?? titulo)}</bdi>;

  const mensagem = mensagemDoCampo(linha, "TITULO");
  return (
    <div className="grid gap-1 md:min-w-32">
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
}

/** Das situações com mensagem: em telas amplas sobra espaço ao lado, e ela quebraria em muitas linhas curtas. */
const COM_MENSAGEM = "md:w-30 amplo:w-64 2xl:w-96";
const BOTAO_DA_SITUACAO = "max-md:h-11 md:px-2 amplo:px-4";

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
  const noQueMudou = comProblema.has("O_QUE_MUDOU");
  return [...doNome.map(({ nome }) => nome), ...(noTitulo ? ["Título"] : []), ...(noQueMudou ? ["O que mudou"] : [])].join(", ");
}

/** O que o envio fará com as outras versões e revisões do documento. */
function descreverEfeito({ rxx, efeito }: OpcaoDeRevisao): string {
  switch (efeito.tipo) {
    case "PRIMEIRO_ENVIO":
      return "Primeiro envio";
    case "COMPLETA_VERSAO":
      return `Entra na v${efeito.versao} da ${rxx}`;
    case "NOVA_VERSAO":
      return `A v${efeito.versao - 1} continua guardada na ${rxx}`;
    case "NOVA_REVISAO":
      return efeito.arquivada ? `A ${efeito.arquivada} vai para Arquivado` : "Revisão nova";
  }
}

/** O foco sairia da página junto com o botão acionado: ele passa antes ao de remover, que fica na linha. */
const passarFocoAoRemover = ({ currentTarget }: MouseEvent) =>
  currentTarget.closest("tr")?.querySelector<HTMLElement>("[data-remover]")?.focus();

function SituacaoDoPedido({ pedido, numero, despachar }: Omit<PropriedadesDaCelula, "linha"> & { pedido: PedidoDeAprovacao }) {
  const { etapa, id } = pedido;
  switch (etapa.nome) {
    case "ESPERANDO":
      return (
        <p className="text-xs text-muted-foreground">
          Recebido. O pedido sai quando os outros arquivos desta prancha chegarem
        </p>
      );
    case "PEDINDO":
      return <p className="text-xs text-muted-foreground">Pedindo aprovação…</p>;
    case "FEITO":
      return (
        <p className="flex items-center gap-1 text-xs">
          <Clock aria-hidden className="size-3.5 text-primary" />
          Aprovação pedida
        </p>
      );
    case "COM_FALHA":
      return (
        <>
          <Mensagem>O pedido de aprovação não foi feito. {semInverterDirecao(etapa.mensagem)}</Mensagem>
          <Button
            variant="outline"
            aria-label={`Pedir de novo, linha ${numero}`}
            onClick={({ currentTarget }) => {
              currentTarget.closest<HTMLElement>("[data-recebido]")?.focus();
              despachar({ tipo: "PEDIDO_TENTADO_DE_NOVO", id });
            }}
            className={BOTAO_DA_SITUACAO}
          >
            Pedir de novo
          </Button>
        </>
      );
  }
}

export const CelulaDaSituacao = memo(function CelulaDaSituacao({
  linha,
  numero,
  despachar,
  pedido,
}: PropriedadesDaCelula & { pedido: PedidoDeAprovacao | null }) {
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
    case "PRONTA": {
      if (etapa.naFila) return <NaFila />;
      const opcao = opcaoEscolhida(linha);
      return (
        <div className="grid justify-items-start gap-1 md:w-28">
          <Etiqueta tom="bom" Icone={Check}>
            Pronto
          </Etiqueta>
          {opcao && <span className="text-xs text-muted-foreground">{descreverEfeito(opcao)}</span>}
        </div>
      );
    }
    case "CALCULANDO_HASH":
      return <span className="text-muted-foreground">Preparando…</span>;
    case "ENVIANDO":
      return <Progresso percentual={etapa.percentual} rotulo={`Envio da linha ${numero}`} />;
    case "CONFIRMANDO":
      return <span className="text-muted-foreground">Confirmando…</span>;
    case "CONCLUIDA": {
      const { numero: revisao, versaoInterna } = etapa.confirmado;
      return (
        // Recebe o foco de "Pedir de novo", que some ao ser acionado.
        <div data-recebido tabIndex={-1} className={cn("grid justify-items-start gap-1 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring max-md:inline-grid", COM_MENSAGEM)}>
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <Etiqueta tom="bom" Icone={Check}>
              Enviado
            </Etiqueta>
            <span className="font-mono text-xs">
              {codigoDaRevisao(revisao)} v{versaoInterna}
            </span>
          </span>
          {pedido && <SituacaoDoPedido pedido={pedido} numero={numero} despachar={despachar} />}
        </div>
      );
    }
    case "COM_FALHA":
      return (
        <div className={cn("grid justify-items-start gap-1", COM_MENSAGEM)}>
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
            className={BOTAO_DA_SITUACAO}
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
