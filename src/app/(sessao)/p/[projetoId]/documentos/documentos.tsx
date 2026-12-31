"use client";

import { cn } from "cn";
import { ArrowUpDown, Folder, FolderTree, ListFilter, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { NavegacaoDePastas, type PastaNavegavel } from "@/components/domain/ArvorePastas";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { ActionBar } from "@/components/domain/ActionBar";
import { AcessoPastaPanel } from "@/components/domain/AcessoPastaPanel";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { ACIONA_A_LINHA, DataTable, PaginasDaTabela, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { MenuDaLista } from "@/components/domain/MenuDaLista";
import { RessalvaAviso } from "@/components/domain/RessalvaAviso";
import { EtiquetaDeDevolvida, nomeDoEstado, RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { VigenciaBadge } from "@/components/domain/VigenciaBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { liberarAcesso, removerAcesso } from "./actions";
import type { Painel } from "./endereco";
import { Inspetor } from "./inspetor";
import { EditarSubpasta, explicar, NovaSubpasta, type MudancaExibida } from "./paineis";
import type { AcessoNaTela } from "./acesso";
import type { LinhaNaTela, OpcaoDaLista, PastaAberta, SubpastaNaTela, TelaDeDocumentos, Vazio } from "./tela";

// Pela largura da área de trabalho, e não da tela: o menu lateral aberto também tira espaço da tabela.
const CARTAO_DAS_PASTAS = `${SUPERFICIE} hidden max-h-full w-60 shrink-0 overflow-auto p-2`;
export const AO_LADO_DA_LISTA = `${CARTAO_DAS_PASTAS} @min-[72rem]/tela:block`;
const AO_LADO_DA_LISTA_E_DO_INSPETOR = `${CARTAO_DAS_PASTAS} @min-[85rem]/tela:block`;

const LINK_DE_ACAO = cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10");
const LINK_DE_TEXTO =
  "inline-flex items-center gap-1 rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

// Onde uma coluna não cabe, o que ela diz vai para a do estado. O inspetor tem tudo.
const COM_REVISAO = "max-md:hidden @max-[37.5rem]/lista:hidden";
const SEM_REVISAO = "md:@min-[37.5rem]/lista:hidden";
const COM_VIGENCIA = "max-md:hidden @max-[44rem]/lista:hidden";
const SEM_VIGENCIA = "md:@min-[44rem]/lista:hidden";
/** Com o inspetor aberto e sem a coluna Vigência, a do estado é a última, e a margem do cartão é dela. */
const ULTIMA_SEM_VIGENCIA = "md:@max-[44rem]/lista:pr-4";

const contar = (total: number) => `${total} ${total === 1 ? "documento" : "documentos"}`;

const Versao = ({ nome }: { nome?: string }) =>
  nome && (
    <>
      {" "}
      <span className="text-xs font-normal text-muted-foreground">{nome}</span>
    </>
  );

const OutrasRevisoes = ({ outras, pedido }: Pick<LinhaNaTela, "outras" | "pedido">) =>
  outras?.map((outra) => (
    <RevisionStatusBadge key={outra.estado} {...outra} pendente={outra.estado === "WIP" && pedido === "PENDENTE"} />
  ));

function colunasDe(
  { emPastaDeEstado, ordens }: TelaDeDocumentos,
  comInspetor: boolean,
  abrir: (linha: LinhaNaTela) => void,
): Coluna<LinhaNaTela>[] {
  const daLinha: Coluna<LinhaNaTela>[] = [
    {
      titulo: "Código",
      ordemNoServidor: ordens.CODIGO,
      celula: (linha) => (
        <Link
          href={linha.endereco}
          prefetch={false}
          scroll={false}
          onNavigate={(evento) => {
            evento.preventDefault();
            abrir(linha);
          }}
          className={cn(ACIONA_A_LINHA, "block w-fit max-w-full text-primary")}
        >
          <CodigoDocumento codigo={linha.codigo} className={comInspetor ? "md:max-w-[clamp(10.5rem,28cqw,14rem)]" : "md:max-w-56"} />
        </Link>
      ),
    },
    {
      titulo: "Título",
      ordemNoServidor: ordens.TITULO,
      semRotuloNaLista: true,
      className: "max-md:order-first",
      celula: ({ titulo, estado, outras, pedido, comRessalvas }) => (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <bdi className="font-semibold wrap-anywhere">{titulo}</bdi>
          {!emPastaDeEstado && <OutrasRevisoes outras={outras} pedido={pedido} />}
          {/* Na pasta de WIP, a coluna do estado mostra os outros. */}
          {emPastaDeEstado && estado === "WIP" && pedido === "PENDENTE" && <RevisionStatusBadge estado="WIP" pendente />}
          {pedido === "DEVOLVIDO" && <EtiquetaDeDevolvida />}
          {comRessalvas && <RessalvaAviso />}
        </span>
      ),
    },
    {
      titulo: "Revisão",
      ordemNoServidor: ordens.REVISAO,
      className: COM_REVISAO,
      celula: ({ rxx, versao }) => (
        <span className="font-mono whitespace-nowrap">
          {rxx}
          <Versao nome={versao} />
        </span>
      ),
    },
    {
      titulo: emPastaDeEstado ? "Em outros estados" : "Estado",
      semRotuloNaLista: true,
      className: comInspetor ? ULTIMA_SEM_VIGENCIA : undefined,
      celula: ({ rxx, versao, estado, vigencia, outras, pedido }) => (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* Em texto corrido, para o selo passar à linha de baixo quando a coluna estreita. */}
          <span className={cn("leading-6", emPastaDeEstado && SEM_REVISAO)}>
            <span className={cn("mr-1 font-mono font-semibold whitespace-nowrap", SEM_REVISAO)}>
              {rxx}
              <Versao nome={versao} />
            </span>{" "}
            {!emPastaDeEstado && <RevisionStatusBadge estado={estado} pendente={estado === "WIP" && pedido === "PENDENTE"} />}
          </span>
          {vigencia && (
            <span className={SEM_VIGENCIA}>
              <VigenciaBadge vigencia={vigencia} />
            </span>
          )}
          {emPastaDeEstado &&
            (outras ? (
              <OutrasRevisoes outras={outras} pedido={pedido} />
            ) : (
              <span aria-hidden className="max-md:hidden">
                —
              </span>
            ))}
        </span>
      ),
    },
    {
      titulo: "Vigência",
      className: COM_VIGENCIA,
      celula: ({ vigencia }) => <VigenciaBadge vigencia={vigencia} />,
    },
  ];
  const doArquivo: Coluna<LinhaNaTela>[] = [
    {
      titulo: "Formatos",
      className: "max-md:hidden whitespace-nowrap @max-[50rem]/lista:hidden",
      celula: ({ formatos }) => formatos,
    },
    // A primeira a sair quando falta espaço: o inspetor também a mostra.
    { titulo: "Equipe", className: "max-md:hidden @max-[68rem]/lista:hidden", celula: ({ equipe }) => equipe },
    {
      titulo: "Data",
      ordemNoServidor: ordens.DATA,
      semRotuloNaLista: true,
      celula: ({ formatos, data }) => (
        <span className="tabular-nums md:whitespace-nowrap max-md:text-xs max-md:text-muted-foreground">
          <span className="md:hidden">{formatos} · </span>
          {data}
        </span>
      ),
    },
  ];
  return [...daLinha, ...(comInspetor ? [] : doArquivo)].map((coluna, indice, todas) => ({
    ...coluna,
    className: cn(indice > 0 && (indice < todas.length - 1 ? "md:px-3" : "md:pl-3"), coluna.className),
  }));
}

const Subpastas = ({ subpastas }: { subpastas: readonly SubpastaNaTela[] }) => (
  <nav aria-label="Subpastas">
    <ul>
      {subpastas.map(({ chave, nome, endereco, documentos, porEstado }) => (
        <li key={chave} className="border-b border-divider">
          <Link
            href={endereco}
            prefetch={false}
            className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Folder aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <span className="mr-auto min-w-0 font-semibold wrap-anywhere">{nome}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {porEstado?.map(({ estado, documentos: noEstado }) => `${noEstado} ${nomeDoEstado(estado)}`).join(" · ") ||
                contar(documentos)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

function SemLinhas({ vazio, enderecoDasEquipes }: { vazio: Vazio; enderecoDasEquipes: string | null }) {
  const acao = (rotulo: string, endereco: string): ReactNode => (
    <Link href={endereco} className={LINK_DE_ACAO}>
      {rotulo}
    </Link>
  );
  switch (vazio.motivo) {
    case "PROJETO":
      return (
        <EstadoVazio
          titulo="Ainda não há documentos"
          acao={enderecoDasEquipes && acao("Organizar as equipes", enderecoDasEquipes)}
        >
          Os documentos do projeto aparecerão aqui.
        </EstadoVazio>
      );
    case "PASTA":
      return (
        <EstadoVazio
          titulo="Nenhum documento nesta pasta"
          acao={acao("Ver todos os documentos", vazio.enderecoDeTudo)}
        >
          Escolha outra pasta ou veja todos os documentos.
        </EstadoVazio>
      );
    case "SO_SUBPASTAS":
      return <p className="px-4 py-6 text-center text-muted-foreground">Os documentos estão nas subpastas acima.</p>;
    case "NAO_ENCONTRADO":
      return (
        <EstadoVazio titulo="Não encontrado" acao={acao("Ver todos os documentos", vazio.enderecoDeTudo)}>
          Esta pasta não existe ou você não tem acesso a ela.
        </EstadoVazio>
      );
    case "BUSCA":
      return (
        <EstadoVazio
          titulo={`Nenhum resultado para “${vazio.busca}”`}
          acao={
            <div className="flex flex-wrap justify-center gap-x-2">
              {acao("Limpar busca", vazio.limpar)}
              {vazio.emTudo && acao("Buscar em tudo", vazio.emTudo)}
            </div>
          }
        >
          A busca procura no código e no título. Confira o que foi digitado.
        </EstadoVazio>
      );
    case "FILTRO":
      return (
        <EstadoVazio titulo="Nenhum documento com este filtro" acao={acao("Limpar filtros", vazio.limpar)}>
          O filtro de pedidos está em “{vazio.filtro}”.
        </EstadoVazio>
      );
    case "PAGINA":
      return (
        <EstadoVazio titulo="Não há mais documentos" acao={acao("Ir para a primeira página", vazio.primeira)}>
          A lista tem menos páginas do que o endereço pede.
        </EstadoVazio>
      );
  }
}

function PastasPorCima({ pastas, className }: { pastas: readonly PastaNavegavel[]; className: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger render={<Button variant="outline" className={cn("max-md:h-11 max-md:px-3", className)} />}>
        <FolderTree aria-hidden />
        Pastas
      </SheetTrigger>
      <SheetContent side="left" showCloseButton={false} className="gap-0 data-[side=left]:w-80 data-[side=left]:max-w-[calc(100%-2.75rem)]">
        <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-4">
          <SheetTitle className="text-lg font-bold">Pastas</SheetTitle>
          <Button variant="ghost" className="size-11" aria-label="Fechar" onClick={() => setAberto(false)}>
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-4">
          <NavegacaoDePastas pastas={pastas} aoEscolher={() => setAberto(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Só onde a tabela vira lista e perde o cabeçalho. */
const Ordenar = ({ opcoes }: { opcoes: readonly OpcaoDaLista[] }) => (
  <MenuDaLista
    opcoes={opcoes}
    botao={<Button variant="outline" aria-label="Ordenar" className="size-11 px-0 md:hidden" />}
  >
    <ArrowUpDown aria-hidden />
  </MenuDaLista>
);

const FiltrarPorPedido = ({ filtro: { opcoes, emVigor } }: { filtro: NonNullable<TelaDeDocumentos["filtroDePedido"]> }) => (
  <MenuDaLista
    opcoes={opcoes}
    botao={
      <Button
        variant="outline"
        aria-label={`Filtrar por pedido${emVigor ? `: ${emVigor.nome}` : ""}`}
        className="max-md:size-11 max-md:px-0"
      />
    }
  >
    <ListFilter aria-hidden />
    <span className="max-md:hidden">Pedidos</span>
  </MenuDaLista>
);

const Cabecalho = ({
  caminho,
  busca,
  filtro,
}: Pick<TelaDeDocumentos, "caminho" | "busca"> & { filtro?: NonNullable<TelaDeDocumentos["filtroDePedido"]>["emVigor"] }) => (
  <>
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 max-md:flex-1 max-md:basis-38">
      <TituloDaPagina>Documentos</TituloDaPagina>
      <p className="text-xs text-muted-foreground wrap-anywhere">{caminho}</p>
    </div>
    {busca && (
      <p className="order-last flex basis-full flex-wrap items-center gap-x-4 text-xs">
        <span className="wrap-anywhere">Busca: “{busca.texto}”</span>
        <Link href={busca.limpar} prefetch={false} className={LINK_DE_TEXTO}>
          <X aria-hidden className="size-3.5" />
          Limpar
        </Link>
        {busca.emTudo && (
          <Link href={busca.emTudo} prefetch={false} className={LINK_DE_TEXTO}>
            Buscar em tudo
          </Link>
        )}
      </p>
    )}
    {filtro && (
      <p className="order-last flex basis-full flex-wrap items-center gap-x-4 text-xs">
        <span>Pedidos: {filtro.nome}</span>
        <Link href={filtro.limpar} prefetch={false} className={LINK_DE_TEXTO}>
          <X aria-hidden className="size-3.5" />
          Limpar filtro
        </Link>
      </p>
    )}
  </>
);

type Aberto = Readonly<Pick<TelaDeDocumentos, "documentoId"> & { painel: Painel | null }>;

function PainelDaPasta({
  painel,
  projetoId,
  pasta,
  acesso,
  mudanca,
  aoMover,
  aoDispensar,
  aoGravar,
  aoExcluir,
  aoMudarAcesso,
  aoFechar,
}: {
  painel: Painel | null;
  projetoId: string;
  pasta: PastaAberta;
  /** Nulo enquanto não chega. */
  acesso: AcessoNaTela | null;
  mudanca: MudancaExibida | null;
  aoMover: (mudanca: MudancaExibida) => void;
  aoDispensar: () => void;
  aoGravar: () => void;
  aoExcluir: () => void;
  aoMudarAcesso: () => void;
  aoFechar: () => void;
}) {
  switch (painel) {
    case "acesso":
      return (
        <AcessoPastaPanel
          caminho={pasta.caminho}
          acesso={acesso}
          liberar={(nova) =>
            explicar(
              liberarAcesso({ projetoId, ...pasta.lugar, ...nova, estados: [...nova.estados] }),
              "A pasta, a equipe ou a pessoa não existe mais. Atualize a página e tente de novo.",
            )
          }
          remover={(liberacaoId) =>
            explicar(removerAcesso({ projetoId, liberacaoId }), "Este acesso já foi removido. Atualize a página.")
          }
          aoLiberar={() => {
            toast.success("Acesso liberado");
            aoMudarAcesso();
          }}
          aoRemover={() => {
            toast.success("Acesso removido");
            aoMudarAcesso();
          }}
          aoFechar={aoFechar}
        />
      );
    case "nova-subpasta":
      return <NovaSubpasta projetoId={projetoId} pasta={pasta} aoCriar={aoGravar} aoFechar={aoFechar} />;
    case "subpasta":
      return (
        <EditarSubpasta
          projetoId={projetoId}
          pasta={pasta}
          mudanca={mudanca}
          aoRenomear={aoGravar}
          aoMover={aoMover}
          aoDispensar={aoDispensar}
          aoExcluir={aoExcluir}
          aoFechar={aoFechar}
        />
      );
    default:
      return null;
  }
}

export function Documentos({
  projetoId,
  tela,
  enderecoDasEquipes,
}: {
  projetoId: string;
  tela: TelaDeDocumentos;
  /** Nulo para quem não as organiza. */
  enderecoDasEquipes: string | null;
}) {
  const router = useRouter();
  const [, navegar] = useTransition();
  // O painel responde ao clique, e não à chegada dos dados: depois, ele tomaria o foco de quem já foi adiante.
  const [{ documentoId, painel }, mostrar] = useOptimistic<Aberto>(tela);
  const irPara = (endereco: string, proximo: Partial<Aberto> = {}) =>
    navegar(() => {
      mostrar({ documentoId: null, painel: null, ...proximo });
      router.push(endereco, { scroll: false });
    });
  /** Depois de gravar. O painel espera pelos dados novos, com o botão ocupado, e só então muda. */
  const atualizar = (endereco?: string) => {
    if (endereco) router.push(endereco, { scroll: false });
    router.refresh();
  };
  const [mudanca, setMudanca] = useState<(MudancaExibida & { readonly alvo: string }) | null>(null);
  const mudancaDe = (alvo: string | null) => (mudanca?.alvo === alvo ? mudanca : null);
  const fechar = () => {
    setMudanca(null);
    irPara(tela.semInspetor);
  };

  const { pastaAberta } = tela;
  const daPasta = documentoId === null && pastaAberta ? painel : null;
  const comInspetor = documentoId !== null || daPasta !== null;
  const situacao = documentoId === tela.documentoId ? (tela.inspetor ?? "NAO_ENCONTRADO") : "CARREGANDO";
  const { vazio, subpastas, linhas } = tela;
  return (
    <div className="@container/tela flex min-h-0 flex-1 flex-col">
      <ListaComPainel
        titulo={
          <Cabecalho
            caminho={tela.caminho}
            busca={vazio?.motivo === "BUSCA" ? null : tela.busca}
            filtro={tela.filtroDePedido?.emVigor}
          />
        }
        acoes={
          <>
            <div className="flex gap-2">
              <PastasPorCima
                pastas={tela.pastas}
                className={comInspetor ? "@min-[85rem]/tela:hidden" : "@min-[72rem]/tela:hidden"}
              />
              <Ordenar opcoes={tela.opcoesDeOrdem} />
              {tela.filtroDePedido && <FiltrarPorPedido filtro={tela.filtroDePedido} />}
            </div>
            {pastaAberta && (
              <ActionBar
                acoes={pastaAberta.barra.map(({ rotulo, estado, endereco, painel: dele }) => ({
                  rotulo,
                  estado,
                  aoAcionar: () => irPara(endereco, { painel: dele }),
                }))}
              />
            )}
            {tela.enderecoDeEnviar && (
              <Link href={tela.enderecoDeEnviar} className={cn(buttonVariants(), "h-11 max-sm:grow md:h-10")}>
                <Upload aria-hidden />
                Enviar arquivos
              </Link>
            )}
          </>
        }
        lateral={
          <div className={comInspetor ? AO_LADO_DA_LISTA_E_DO_INSPETOR : AO_LADO_DA_LISTA}>
            <NavegacaoDePastas pastas={tela.pastas} />
          </div>
        }
        rodape={<PaginasDaTabela {...tela.paginas} />}
        painel={
          documentoId !== null ? (
            <Inspetor
              key={documentoId}
              projetoId={projetoId}
              documentoId={documentoId}
              situacao={situacao}
              tituloDaLinha={linhas.find((linha) => linha.documentoId === documentoId)?.titulo}
              movendo={painel === "mover"}
              mudanca={mudancaDe(documentoId)}
              aoAbrirMover={(endereco) => {
                setMudanca(null);
                irPara(endereco, { documentoId, painel: "mover" });
              }}
              aoVoltar={(endereco) => irPara(endereco, { documentoId })}
              aoMover={(feita, endereco) => {
                setMudanca({ ...feita, alvo: documentoId });
                atualizar(endereco);
              }}
              aoDispensar={() => setMudanca(null)}
              aoFechar={fechar}
            />
          ) : (
            pastaAberta && (
              <PainelDaPasta
                key={`${painel} ${Object.values(pastaAberta.lugar).join(" ")}`}
                painel={painel}
                projetoId={projetoId}
                pasta={pastaAberta}
                acesso={tela.acesso ?? null}
                mudanca={mudancaDe(pastaAberta.lugar.pastaId)}
                aoMover={(feita) => {
                  setMudanca({ ...feita, alvo: pastaAberta.lugar.pastaId! });
                  atualizar();
                }}
                aoDispensar={() => setMudanca(null)}
                aoGravar={() => atualizar(tela.semInspetor)}
                aoExcluir={() => atualizar(pastaAberta.enderecoDeFora)}
                aoMudarAcesso={() => atualizar()}
                aoFechar={fechar}
              />
            )
          )
        }
      >
        {subpastas.length > 0 && <Subpastas subpastas={subpastas} />}
        <DataTable
          rotulo="Documentos"
          colunas={colunasDe(tela, comInspetor, (linha) => irPara(linha.endereco, { documentoId: linha.documentoId }))}
          itens={linhas}
          chave={(linha) => linha.documentoId}
          selecionado={documentoId}
          vazio={vazio && <SemLinhas vazio={vazio} enderecoDasEquipes={enderecoDasEquipes} />}
        />
      </ListaComPainel>
    </div>
  );
}
