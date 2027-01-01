"use client";

import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { observarSaida } from "../hooks/use-aviso-ao-sair";
import { focoDeReserva } from "../hooks/use-foco-emprestado";

export interface ItemNaTela {
  readonly id: string;
  /** A frase dele sozinho. */
  readonly texto: string;
  /** Como `RIA-ARQ-EX-PL-F001-R02`. */
  readonly codigo: string | null;
  readonly titulo: string | null;
  readonly detalhe: { readonly rotulo: string; readonly texto: string } | null;
  readonly quando: string;
  readonly haQuanto: string;
  readonly endereco: string;
}

export interface AvisoNaTela {
  readonly grupo: string;
  readonly texto: string;
  readonly lido: boolean;
  readonly quando: string;
  readonly haQuanto: string;
  /** Com mais de um, o aviso se expande. */
  readonly itens: readonly ItemNaTela[];
}

export interface DiaDeAvisos {
  /** Como `2027-01-15`. */
  readonly dia: string;
  readonly titulo: string;
  readonly avisos: readonly AvisoNaTela[];
}

type MarcarLido = (grupo: string) => Promise<unknown>;

interface PropriedadesDoAviso {
  readonly aviso: AvisoNaTela;
  /** Na tela: pode já ter sido lido em outra aba, sem que `aviso` o diga. */
  readonly lido: boolean;
  readonly marcarLido: MarcarLido;
  /** Marcado, com o destino aberto em outra aba. */
  readonly aoLerEmOutraAba: (aviso: AvisoNaTela) => void;
}

const LINHA = "relative flex gap-3 px-4 py-3 hover:bg-surface";
/** O link ou o botão alcança a linha inteira. A margem de rolagem impede que o título do dia, fixo, cubra o que tem foco. */
const ALCANCA_A_LINHA =
  "min-w-0 scroll-mt-14 rounded-sm text-left outline-none wrap-anywhere after:absolute after:inset-0 hover:underline focus-visible:ring-3 focus-visible:ring-ring";

const Codigo = ({ children }: { children: string }) => (
  <span className="inline-block max-w-full font-mono text-[0.9em]">{children}</span>
);

/** O código da revisão no meio da frase, como nas demais telas. */
function TextoComCodigo({ texto, codigo }: { texto: string; codigo: string | null }) {
  const inicio = codigo ? texto.indexOf(codigo) : -1;
  if (!codigo || inicio < 0) return texto;
  return (
    <>
      {texto.slice(0, inicio)}
      <Codigo>{codigo}</Codigo>
      {texto.slice(inicio + codigo.length)}
    </>
  );
}

const Quando = ({ quando, haQuanto }: Pick<ItemNaTela, "quando" | "haQuanto">) => (
  <p className="text-xs text-muted-foreground tabular-nums">
    {quando} · {haQuanto}
  </p>
);

const Detalhe = ({ detalhe }: Pick<ItemNaTela, "detalhe">) =>
  detalhe && (
    <p className="text-xs whitespace-pre-line text-muted-foreground wrap-anywhere">
      <span className="font-semibold text-foreground">{detalhe.rotulo}:</span> {detalhe.texto}
    </p>
  );

const Marca = ({ lido }: { lido: boolean }) => (
  <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", !lido && "bg-primary")} />
);

const peso = (lido: boolean) => (lido ? "font-normal" : "font-bold");
const NaoLido = ({ lido }: { lido: boolean }) => !lido && <span className="sr-only">Não lido: </span>;

/** Em ms. Com a rede lenta, chegar ao destino importa mais que chegar com o sino já certo. */
const ESPERA_PELA_MARCACAO = 2_500;

/**
 * Um link comum, que funciona também em outra aba. No clique comum, a página de destino só é pedida depois de o aviso
 * estar lido: assim, o sino já chega com o número certo. Se a marcação falhar ou demorar, a pessoa chega do mesmo jeito.
 */
function LinkDoAviso({
  aviso,
  endereco,
  marcarLido,
  aoLerEmOutraAba,
  className,
  children,
}: Omit<PropriedadesDoAviso, "lido"> & {
  endereco: string;
  className?: string;
  children: ReactNode;
}) {
  const { grupo, lido } = aviso;
  const router = useRouter();
  const link = useRef<HTMLAnchorElement>(null);
  const [esperando, esperar] = useState(false);
  const [navegando, iniciar] = useTransition();
  const abrindo = esperando || navegando;
  const podeSumir = useRef(false);
  useLayoutEffect(() => {
    const elemento = link.current;
    return () => {
      // Lido, o aviso sai de "Não lidos", e o foco se perderia com ele.
      if (podeSumir.current && elemento === document.activeElement) focoDeReserva()?.focus({ preventScroll: true });
    };
  }, []);

  const marcar = () =>
    marcarLido(grupo).then(
      () => true,
      () => false,
    );
  /** Só se marcou: sem rede, atualizar recarregaria a página em que a pessoa está. */
  const depoisDeMarcar = async (marcacao: Promise<boolean>, seguir: () => void) => {
    if (await marcacao) seguir();
  };

  const emOutraAba = ({ ctrlKey, metaKey, shiftKey, button }: MouseEvent) => {
    if (lido || !(ctrlKey || metaKey || shiftKey || button === 1)) return;
    podeSumir.current = true;
    void depoisDeMarcar(marcar(), () => aoLerEmOutraAba(aviso));
  };

  // A espera fica fora da transição: o React seguraria nela qualquer outra navegação até a marcação terminar.
  const abrir = async () => {
    const { saiu, parar } = observarSaida(link.current!);
    esperar(true);
    const marcacao = marcar();
    const aTempo = await Promise.race([
      marcacao.then(() => true),
      new Promise<boolean>((resolver) => setTimeout(resolver, ESPERA_PELA_MARCACAO, false)),
    ]);
    const desistiu = saiu();
    parar();
    esperar(false);
    if (!desistiu) {
      iniciar(() => {
        router.push(endereco);
        // Esvazia o que o Next.js guarda para "voltar": sem isto, o aviso reapareceria como não lido.
        if (aTempo) router.refresh();
      });
    }
    if (desistiu || !aTempo) await depoisDeMarcar(marcacao, () => router.refresh());
  };

  return (
    <Link
      ref={link}
      href={endereco}
      prefetch={false}
      aria-busy={abrindo || undefined}
      onClick={emOutraAba}
      onAuxClick={emOutraAba}
      onNavigate={(evento) => {
        if (lido) return;
        evento.preventDefault();
        if (!abrindo) void abrir();
      }}
      className={cn(ALCANCA_A_LINHA, "aria-busy:opacity-60", className)}
    >
      {children}
    </Link>
  );
}

function AvisoDeUmItem({ lido, ...doLink }: PropriedadesDoAviso) {
  const [item] = doLink.aviso.itens;
  return (
    <div className={LINHA}>
      <Marca lido={lido} />
      <div className="grid min-w-0 flex-1 justify-items-start gap-1">
        <LinkDoAviso {...doLink} endereco={item.endereco} className={peso(lido)}>
          <NaoLido lido={lido} />
          <TextoComCodigo texto={item.texto} codigo={item.codigo} />
        </LinkDoAviso>
        {item.codigo && item.titulo && <bdi className="wrap-anywhere">{item.titulo}</bdi>}
        <Detalhe detalhe={item.detalhe} />
        <Quando {...item} />
      </div>
    </div>
  );
}

function AvisoDeVariosItens({ lido, ...doLink }: PropriedadesDoAviso) {
  const { texto, itens, quando, haQuanto } = doLink.aviso;
  const [aberto, setAberto] = useState(false);
  const idDosItens = useId();
  return (
    <>
      <div className={LINHA}>
        <Marca lido={lido} />
        <div className="grid min-w-0 flex-1 justify-items-start gap-1">
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={idDosItens}
            onClick={() => setAberto(!aberto)}
            className={cn(ALCANCA_A_LINHA, peso(lido))}
          >
            <NaoLido lido={lido} />
            {texto}
          </button>
          <Quando quando={quando} haQuanto={haQuanto} />
        </div>
        <ChevronDown aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground", aberto && "rotate-180")} />
      </div>
      <ul id={idDosItens} aria-label={`Itens de: ${texto}`} hidden={!aberto} className="ml-9 border-l border-divider pb-2">
        {itens.map((item) => (
          <li key={item.id} className="relative grid justify-items-start gap-1 px-3 py-2.5 hover:bg-surface">
            <LinkDoAviso {...doLink} endereco={item.endereco} className="inline-flex flex-wrap gap-x-2 text-primary">
              {item.codigo ? <Codigo>{item.codigo}</Codigo> : item.texto}
              {item.codigo && item.titulo && <bdi className="text-foreground">{item.titulo}</bdi>}
            </LinkDoAviso>
            <Detalhe detalhe={item.detalhe} />
            <Quando {...item} />
          </li>
        ))}
      </ul>
    </>
  );
}

const NENHUM: ReadonlySet<string> = new Set();

/**
 * Aberto em outra aba, um aviso de um item é atualizado na hora. Em "Não lidos", um grupo sairia da lista antes de a
 * pessoa abrir os outros itens: ele fica, só com a aparência de lido, e a página, com o sino, espera a próxima navegação.
 */
function useLidosQueFicam(dias: readonly DiaDeAvisos[], soNaoLidos: boolean) {
  const router = useRouter();
  const [vistos, setVistos] = useState(dias);
  const [lidos, setLidos] = useState(NENHUM);
  // O que chega do servidor já diz o que foi lido.
  if (dias !== vistos) {
    setVistos(dias);
    setLidos(NENHUM);
  }

  const montada = useRef(false);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);
  const esperando = useRef(false);
  const ficam = lidos.size > 0;
  useEffect(() => {
    if (!ficam) return;
    esperando.current = true;
    return () => {
      esperando.current = false;
      // Esvazia o que o Next.js guarda para "voltar": sem isto, o grupo reapareceria como não lido.
      router.refresh();
    };
  }, [ficam, router]);

  const aoLerEmOutraAba = ({ grupo, itens }: AvisoNaTela) => {
    const fica = montada.current && soNaoLidos && (itens.length > 1 || esperando.current);
    if (fica) setLidos((antes) => new Set([...antes, grupo]));
    else router.refresh();
  };
  return { lidos, aoLerEmOutraAba };
}

export function ListaDeAvisos({
  dias,
  soNaoLidos,
  marcarLido,
}: {
  dias: readonly DiaDeAvisos[];
  soNaoLidos: boolean;
  marcarLido: MarcarLido;
}) {
  const id = useId();
  const { lidos, aoLerEmOutraAba } = useLidosQueFicam(dias, soNaoLidos);
  return dias.map(({ dia, titulo, avisos }) => (
    <section key={dia} aria-labelledby={`${id}-${dia}`} className="not-first:border-t not-first:border-divider">
      <h2
        id={`${id}-${dia}`}
        className="sticky top-0 z-10 border-b border-divider bg-card px-4 py-2.5 text-xs font-bold text-muted-foreground"
      >
        {titulo}
      </h2>
      <ul>
        {avisos.map((aviso) => {
          const Aviso = aviso.itens.length === 1 ? AvisoDeUmItem : AvisoDeVariosItens;
          return (
            <li key={aviso.grupo} className="border-divider not-first:border-t">
              <Aviso
                aviso={aviso}
                lido={aviso.lido || lidos.has(aviso.grupo)}
                marcarLido={marcarLido}
                aoLerEmOutraAba={aoLerEmOutraAba}
              />
            </li>
          );
        })}
      </ul>
    </section>
  ));
}

/** Cada linha tem a altura mais comum: a frase e a data. Abaixo de 768 px, a frase costuma ocupar duas linhas. */
export const ListaDeAvisosCarregando = () => (
  <div role="status">
    <span className="sr-only">Carregando…</span>
    <div aria-hidden>
      <div className="border-b border-divider px-4 py-3">
        <Skeleton className="h-4 w-16" />
      </div>
      {Array.from({ length: 5 }, (_, linha) => (
        <div key={linha} className="grid gap-1 border-b border-divider py-3 pr-4 pl-9 last:border-b-0">
          <div className="flex h-10 flex-col justify-around md:h-5">
            <Skeleton className="h-4 w-full md:w-2/3" />
            <Skeleton className="h-4 w-1/2 md:hidden" />
          </div>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ))}
    </div>
  </div>
);
