"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Abas } from "@/components/domain/Abas";
import { PaginasDaTabela } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { ListaDeAvisos } from "@/components/domain/ListaDeAvisos";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { observarSaida } from "@/components/hooks/use-aviso-ao-sair";
import { focoDeReserva } from "@/components/hooks/use-foco-emprestado";
import { Button, buttonVariants } from "@/components/ui/button";
import { marcarAvisoLido, marcarTodosOsAvisosLidos } from "./actions";
import type { TelaDeAvisos, VazioDosAvisos } from "./tela";

const NAO_MARCOU = "Não foi possível marcar os avisos como lidos. Confira a sua conexão e tente de novo.";
const LISTA_MUDOU = "A lista mudou depois que você a abriu. Confira os avisos e tente de novo.";

function SemAvisos({ vazio }: { vazio: VazioDosAvisos }) {
  const acao = (rotulo: string, endereco: string) => (
    <Link href={endereco} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10")}>
      {rotulo}
    </Link>
  );
  switch (vazio.motivo) {
    case "NENHUM":
      return (
        <EstadoVazio titulo="Ainda não há avisos">
          Quando algo neste projeto pedir a sua atenção, como uma revisão nova, aparecerá aqui.
        </EstadoVazio>
      );
    case "TODOS_LIDOS":
      return (
        <EstadoVazio titulo="Nenhum aviso não lido" acao={acao("Ver todos os avisos", vazio.verTodos)}>
          Você já leu os avisos deste projeto.
        </EstadoVazio>
      );
    case "PAGINA":
      return (
        <EstadoVazio titulo="Não há mais avisos" acao={acao("Ir para a primeira página", vazio.primeira)}>
          A lista tem menos páginas do que o endereço pede.
        </EstadoVazio>
      );
  }
}

function MarcarTodos({ projetoId, ultimoId }: { projetoId: string; ultimoId: string }) {
  const router = useRouter();
  const botao = useRef<HTMLButtonElement>(null);
  const [marcando, setMarcando] = useState(false);
  const [atualizando, iniciar] = useTransition();
  // A espera fica fora da transição: o React seguraria nela qualquer outra navegação até a marcação terminar.
  const marcar = async () => {
    const { saiu, parar } = observarSaida(botao.current!);
    setMarcando(true);
    const resultado = await marcarTodosOsAvisosLidos({ projetoId, ultimoId }).catch(() => null);
    const ficou = !saiu();
    parar();
    setMarcando(false);
    if (!resultado) return void toast.error(NAO_MARCOU);
    if (!resultado.ok) {
      toast.error(resultado.erro.codigo === "NAO_ENCONTRADO" ? LISTA_MUDOU : resultado.erro.mensagem);
    } else if (ficou) {
      // O botão some com o último não lido, e o foco se perderia com ele.
      focoDeReserva()?.focus();
    }
    iniciar(() => router.refresh());
  };
  return (
    <Button
      ref={botao}
      variant="outline"
      disabled={marcando || atualizando}
      onClick={() => void marcar()}
      className="max-md:h-11"
    >
      Marcar todos como lidos
    </Button>
  );
}

/** Com a altura do botão mesmo sem ele: o cartão não se move quando ele aparece ou some. */
export const AcoesDosAvisos = ({ children }: { children?: ReactNode }) => <div className="min-h-11 md:min-h-10">{children}</div>;

export function Avisos({
  tela: { projetoId, abas, soNaoLidos, dias, vazio, ultimoId, temNaoLidos, paginas },
}: {
  tela: TelaDeAvisos;
}) {
  return (
    <ListaComPainel
      titulo={<TituloDaPagina>Avisos</TituloDaPagina>}
      acoes={
        <AcoesDosAvisos>{temNaoLidos && ultimoId && <MarcarTodos projetoId={projetoId} ultimoId={ultimoId} />}</AcoesDosAvisos>
      }
      topo={<Abas rotulo="Filtro dos avisos" abas={abas} className="mx-0 px-1 md:mx-0" />}
      // "0 avisos" só repetiria o que o vazio já diz.
      rodape={vazio && vazio.motivo !== "PAGINA" ? undefined : <PaginasDaTabela {...paginas} />}
      rodapeRolaNoCelular
    >
      {vazio && <SemAvisos vazio={vazio} />}
      {ultimoId && (
        <ListaDeAvisos
          dias={dias}
          soNaoLidos={soNaoLidos}
          marcarLido={(grupo) => marcarAvisoLido({ projetoId, grupo, ultimoId })}
        />
      )}
    </ListaComPainel>
  );
}
