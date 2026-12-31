"use client";

import { cn } from "cn";
import { ChevronRight, EllipsisVertical } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EstadoDaRevisao, Vigencia } from "@/core/domain/documento";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { Confirmacao } from "./Confirmacao";
import { Campo } from "./Formulario";
import { RessalvaAviso } from "./RessalvaAviso";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "./RevisionStatusBadge";
import { VigenciaBadge } from "./VigenciaBadge";

export interface ArquivoParaBaixar {
  readonly id: string;
  readonly formato: string;
}

interface Entrega {
  readonly data: string;
  readonly endereco: string;
  /** A que está na tela. */
  readonly aberta: boolean;
  readonly arquivos: readonly ArquivoParaBaixar[];
  /** Um texto por arquivo. Ausente sem nenhum e para quem não pode lê-los. */
  readonly oQueMudou?: readonly string[];
}

export interface VersaoNoHistorico extends Entrega {
  /** Como `v2`. */
  readonly nome: string;
  readonly atual: boolean;
}

export interface RevisaoNoHistorico extends Entrega {
  /** Como `R02`. */
  readonly rxx: string;
  /** Como `v2`. Com `versoes`, ausente com uma só e para quem não pode saber que há outras. */
  readonly versao?: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  /** Da mais nova à mais antiga. */
  readonly versoes?: readonly VersaoNoHistorico[];
  /** Os formatos que faltam nesta e a revisão anterior que os tem. */
  readonly soNaAnterior?: readonly { readonly formato: string; readonly rxx: string; readonly endereco: string }[];
  readonly pedido?: "PENDENTE" | "DEVOLVIDO";
  readonly comRessalvas?: true;
  /** Ausente para quem não a retoma. Com o motivo, a ação aparece bloqueada. */
  readonly retomar?: { readonly revisaoId: string; readonly motivoDoBloqueio?: string };
}

export interface PedidoDeDownload {
  readonly arquivos: readonly ArquivoParaBaixar[];
  /** Como `R02` ou `R02 v1`, para os botões de cada linha terem nomes diferentes. */
  readonly de: string;
  readonly compacto?: boolean;
}

interface Acoes {
  /** O botão e, em seguida, a mensagem de erro, que ocupa a linha inteira da grade. */
  readonly baixar: (pedido: PedidoDeDownload) => ReactNode;
  readonly retomar: (revisaoId: string, motivo: string) => Promise<ResultadoDaAction<void>>;
  /** Atualiza a tela. A confirmação fica aberta, com o botão ocupado, até os dados novos chegarem. */
  readonly aoRetomar: (rxx: string) => void;
}

const LINK =
  "inline-flex w-fit items-center rounded-sm font-mono font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11 max-md:min-w-11";
// O destaque da aberta vai até a borda do painel, que informa em `--lado` a margem dele.
const LINHA =
  "-mx-(--lado,0px) grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-1 px-(--lado,0px) py-3 group-aria-[current=true]/revisao:bg-selected group-aria-[current=true]/revisao:shadow-[inset_3px_0_0_var(--primary)]";
const LISTA = "grid divide-y divide-divider";

const OQueMudou = ({ textos }: { textos?: readonly string[] }) =>
  textos?.map((texto, indice) => (
    <p key={indice} className="text-xs wrap-anywhere">
      <span className="sr-only">O que mudou: </span>
      <bdi>{texto}</bdi>
    </p>
  ));

/** Uma linha por revisão, com as versões e as arquivadas recolhidas até a pessoa pedi-las ou uma delas estar na tela. */
export function HistoricoRevisoes({ revisoes, ...acoes }: { revisoes: readonly RevisaoNoHistorico[] } & Acoes) {
  const raiz = useRef<HTMLDivElement>(null);
  const [retomando, setRetomando] = useState<string | null>(null);
  const retomada = useRef<string | null>(null);
  // A linha da retomada sai de Arquivadas, e o foco se perderia com o que estava nela.
  useEffect(() => {
    const chegou = revisoes.find(({ rxx, estado }) => rxx === retomada.current && estado !== "ARQUIVADO");
    if (!chegou) return;
    retomada.current = null;
    raiz.current?.querySelector<HTMLElement>(`[data-revisao="${chegou.rxx}"]`)?.focus();
  }, [revisoes]);

  const emWip = revisoes.find(({ estado }) => estado === "WIP")?.rxx;
  const daLinha = ({ rxx }: RevisaoNoHistorico) => ({
    ...acoes,
    emWip,
    retomando: retomando === rxx,
    aoAbrirRetomada: () => setRetomando(rxx),
    aoDesistir: () => setRetomando(null),
  });
  const aoRetomar = (rxx: string) => {
    retomada.current = rxx;
    acoes.aoRetomar(rxx);
    setRetomando(null);
  };

  const arquivadas = revisoes.filter(({ estado }) => estado === "ARQUIVADO");
  return (
    // `relative`: sem isto, os textos só para leitores de tela esticariam a página além do painel que rola.
    <div ref={raiz} className="relative grid grid-cols-1">
      {arquivadas.length < revisoes.length && (
        <ul className={LISTA}>
          {revisoes
            .filter(({ estado }) => estado !== "ARQUIVADO")
            .map((revisao) => (
              <LinhaDaRevisao key={revisao.rxx} revisao={revisao} {...daLinha(revisao)} aoRetomar={aoRetomar} />
            ))}
        </ul>
      )}
      {arquivadas.length > 0 && (
        <Recolhida
          rotulo={`Arquivadas (${arquivadas.length})`}
          contemAAberta={arquivadas.some(estaNaTela)}
          className={cn("text-sm", arquivadas.length < revisoes.length && "border-t border-divider pt-2")}
        >
          <ul className={LISTA}>
            {arquivadas.map((revisao) => (
              <LinhaDaRevisao key={revisao.rxx} revisao={revisao} {...daLinha(revisao)} aoRetomar={aoRetomar} />
            ))}
          </ul>
        </Recolhida>
      )}
    </div>
  );
}

const temVersaoAberta = ({ versoes }: RevisaoNoHistorico) => versoes?.some(({ aberta }) => aberta) ?? false;
const estaNaTela = (revisao: RevisaoNoHistorico) => revisao.aberta || temVersaoAberta(revisao);

function LinhaDaRevisao({
  revisao,
  emWip,
  retomando,
  aoAbrirRetomada,
  aoDesistir,
  baixar,
  retomar,
  aoRetomar,
}: {
  revisao: RevisaoNoHistorico;
  emWip?: string;
  retomando: boolean;
  aoAbrirRetomada: () => void;
  aoDesistir: () => void;
} & Acoes) {
  const { rxx, versao, estado, vigencia, data, endereco, aberta, arquivos, versoes, soNaAnterior } = revisao;
  const arquivada = estado === "ARQUIVADO";
  return (
    <li aria-current={aberta ? "true" : undefined} className="group/revisao">
      <div className={LINHA}>
        <div className="grid min-w-0 gap-1 md:py-0.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={endereco} prefetch={false} data-revisao={rxx} aria-label={`Abrir a ${rxx}`} className={LINK}>
              {rxx}
            </Link>
            {versao && <span className="-ml-1 font-mono text-xs text-muted-foreground max-md:-ml-4">{versao}</span>}
            <RevisionStatusBadge estado={estado} pendente={revisao.pedido === "PENDENTE"} />
            {revisao.pedido === "DEVOLVIDO" && <EtiquetaDeDevolvida />}
            {revisao.comRessalvas && <RessalvaAviso />}
            {vigencia && !arquivada && <VigenciaBadge vigencia={vigencia} />}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            Enviada em {data} · {arquivos.map(({ formato }) => formato).join(", ")}
            {aberta && " · na tela"}
          </p>
          <OQueMudou textos={revisao.oQueMudou} />
          {soNaAnterior && (!arquivada || estaNaTela(revisao)) && (
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
              {soNaAnterior.map((anterior) => (
                <span key={anterior.formato}>
                  {anterior.formato}:{" "}
                  <Link href={anterior.endereco} prefetch={false} className={cn(LINK, "font-sans")}>
                    na {anterior.rxx}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        {revisao.retomar ? <MaisAcoes rxx={rxx} bloqueio={revisao.retomar.motivoDoBloqueio} aoRetomar={aoAbrirRetomada} /> : <span aria-hidden />}
        {baixar({ arquivos, de: rxx })}
        {revisao.retomar && !revisao.retomar.motivoDoBloqueio && retomando && (
          <div className="col-span-full pt-2">
            <RetomarRevisao
              rxx={rxx}
              emWip={emWip}
              retomar={(motivo) => retomar(revisao.retomar!.revisaoId, motivo)}
              aoRetomar={() => aoRetomar(rxx)}
              aoDesistir={aoDesistir}
            />
          </div>
        )}
      </div>
      {versoes && (
        <Recolhida
          rotulo={
            <>
              {versoes.length} versões<span className="sr-only"> da {rxx}</span>
            </>
          }
          contemAAberta={temVersaoAberta(revisao)}
          className={cn("pb-2 text-xs", aberta ? "pt-1" : "-mt-2")}
        >
          <ul aria-label={`Versões da ${rxx}`} className="ml-1.5 grid border-l-2 border-divider pl-2">
            {versoes.map((uma) => (
              <LinhaDaVersao key={uma.nome} rxx={rxx} versao={uma} baixar={baixar} />
            ))}
          </ul>
        </Recolhida>
      )}
    </li>
  );
}

const LinhaDaVersao = ({
  rxx,
  versao: { nome, data, atual, aberta, endereco, arquivos, oQueMudou },
  baixar,
}: { rxx: string; versao: VersaoNoHistorico } & Pick<Acoes, "baixar">) => (
  <li
    aria-current={aberta ? "true" : undefined}
    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg py-0.5 pl-2 aria-[current=true]:rounded-l-none aria-[current=true]:bg-selected aria-[current=true]:shadow-[inset_3px_0_0_var(--primary)]"
  >
    <Link
      href={endereco}
      prefetch={false}
      aria-label={`Abrir a ${nome} da ${rxx}`}
      className={cn(LINK, "min-w-7 text-xs")}
    >
      {nome}
    </Link>
    <div className="grid min-w-0 gap-0.5 py-1">
      <p className="text-xs text-muted-foreground tabular-nums">
        {data}
        {atual && " · atual"}
        {aberta && " · na tela"}
      </p>
      <OQueMudou textos={oQueMudou} />
    </div>
    {baixar({ arquivos, de: `${rxx} ${nome}`, compacto: true })}
  </li>
);

/** Abre sozinha quando passa a conter o que está na tela, e nunca fecha sem a pessoa pedir. */
function Recolhida({
  rotulo,
  contemAAberta,
  className,
  children,
}: {
  rotulo: ReactNode;
  contemAAberta: boolean;
  className: string;
  children: ReactNode;
}) {
  const id = useId();
  const [aberta, setAberta] = useState(contemAAberta);
  const [antes, setAntes] = useState(contemAAberta);
  if (contemAAberta !== antes) {
    setAntes(contemAAberta);
    if (contemAAberta) setAberta(true);
  }
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={aberta}
        aria-controls={id}
        onClick={() => setAberta(!aberta)}
        className="-ml-1 inline-flex h-8 items-center gap-1 rounded-sm pr-1 font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:h-11"
      >
        <ChevronRight aria-hidden className={cn("size-4", aberta && "rotate-90")} />
        {rotulo}
      </button>
      <div id={id} hidden={!aberta} className="text-sm">
        {children}
      </div>
    </div>
  );
}

const BotaoDeMaisAcoes = (propriedades: ComponentProps<typeof Button>) => (
  <Button variant="ghost" size="icon" title="Mais ações" className="text-primary max-md:size-11" {...propriedades}>
    <EllipsisVertical aria-hidden />
  </Button>
);

function MaisAcoes({ rxx, bloqueio, aoRetomar }: { rxx: string; bloqueio?: string; aoRetomar: () => void }) {
  const gatilho = useRef<HTMLButtonElement>(null);
  const item = useRef<HTMLDivElement>(null);
  const escolhida = useRef(false);
  return (
    <DropdownMenu
      onOpenChange={(aberto) => {
        if (aberto) escolhida.current = false;
      }}
      // Só com o menu já fechado, e com o foco no botão: é a ele que a confirmação o devolve se a pessoa desistir.
      onOpenChangeComplete={(aberto) => {
        // O menu não leva o foco ao bloqueado, e quem usa o teclado não chegaria ao motivo.
        if (aberto && bloqueio) item.current?.focus();
        if (aberto || !escolhida.current) return;
        gatilho.current?.focus();
        aoRetomar();
      }}
    >
      <DropdownMenuTrigger ref={gatilho} render={<BotaoDeMaisAcoes aria-label={`Mais ações da ${rxx}`} />} />
      <DropdownMenuContent align="end" finalFocus={() => !escolhida.current} className={bloqueio ? "w-64" : "w-52"}>
        <DropdownMenuItem
          ref={item}
          disabled={bloqueio !== undefined}
          className="min-h-11 px-3 data-disabled:opacity-100 md:min-h-10"
          onClick={() => {
            escolhida.current = true;
          }}
        >
          {bloqueio ? (
            <span className="grid gap-0.5 py-1">
              <span className="opacity-50">Retomar esta revisão</span>
              <span className="text-xs text-muted-foreground">{bloqueio}</span>
            </span>
          ) : (
            "Retomar esta revisão"
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const RetomarRevisao = ({
  rxx,
  emWip,
  retomar,
  aoRetomar,
  aoDesistir,
}: {
  rxx: string;
  emWip?: string;
  retomar: (motivo: string) => Promise<ResultadoDaAction<void>>;
  aoRetomar: () => void;
  aoDesistir: () => void;
}) => (
  <Confirmacao
    titulo={`Retomar a ${rxx}?`}
    rotulo={`Retomar a ${rxx}`}
    // Abaixo do limite da action: um texto longo demais volta com o motivo.
    campos={
      <Campo
        nome="motivo"
        rotulo="Motivo (opcional)"
        ajuda="Até 200 caracteres. Fica no histórico."
        maxLength={500}
        autoComplete="off"
      />
    }
    confirmar={({ motivo }) => retomar(motivo)}
    aoConcluir={aoRetomar}
    aoDesistir={aoDesistir}
  >
    Ela volta a WIP com o mesmo número, os seus arquivos e as suas versões.
    {emWip && ` A ${emWip} vai para Arquivado e também pode ser retomada depois.`}
  </Confirmacao>
);
