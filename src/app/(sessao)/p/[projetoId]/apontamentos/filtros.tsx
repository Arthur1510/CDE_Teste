"use client";

import { cn } from "cn";
import { RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type {
  PrioridadeDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type {
  FiltroDeStatusDoApontamento,
  FiltroDeVinculoPrancha,
  OrdemDeApontamentos,
} from "@/core/ports/apontamento-repository";
import type { DisciplinaNaUi, ResponsavelNaUi } from "@/components/domain/apontamento-tipos";
import type { EstadoDosApontamentos, EstadoLidoDosApontamentos } from "./endereco";

const OPCOES_STATUS: readonly { readonly valor: FiltroDeStatusDoApontamento; readonly rotulo: string }[] = [
  { valor: "EM_ABERTO", rotulo: "Em aberto" },
  { valor: "VENCIDOS", rotulo: "Vencidos" },
  { valor: "ABERTO", rotulo: "Aberto" },
  { valor: "EM_ANDAMENTO", rotulo: "Em andamento" },
  { valor: "RESOLVIDO", rotulo: "Resolvido" },
  { valor: "ENCERRADO", rotulo: "Encerrado" },
  { valor: "TODOS", rotulo: "Todos os status" },
];

const OPCOES_ORDEM: readonly {
  readonly valor: `${OrdemDeApontamentos}:${"CRESCENTE" | "DECRESCENTE"}`;
  readonly rotulo: string;
}[] = [
  { valor: "PRAZO:CRESCENTE", rotulo: "Ordenar: Prazo" },
  { valor: "PRIORIDADE:DECRESCENTE", rotulo: "Ordenar: Prioridade" },
  { valor: "CRIADO_EM:DECRESCENTE", rotulo: "Ordenar: Mais recentes" },
  { valor: "STATUS:CRESCENTE", rotulo: "Ordenar: Status" },
  { valor: "TITULO:CRESCENTE", rotulo: "Ordenar: Título (A–Z)" },
];

export function FiltrosDeApontamentos({
  estado,
  temFiltros,
  disciplinas,
  responsaveis,
  aoMudar,
  aoLimpar,
}: {
  readonly estado: EstadoLidoDosApontamentos;
  readonly temFiltros: boolean;
  readonly disciplinas: readonly DisciplinaNaUi[];
  readonly responsaveis: readonly ResponsavelNaUi[];
  readonly aoMudar: (mudancas: Partial<EstadoDosApontamentos>) => void;
  readonly aoLimpar: () => void;
}) {
  const [buscaDigitada, setBuscaDigitada] = useState(estado.busca);
  const [buscaAnterior, setBuscaAnterior] = useState(estado.busca);
  const [maisFiltrosAbertos, setMaisFiltrosAbertos] = useState(false);

  if (buscaAnterior !== estado.busca) {
    setBuscaAnterior(estado.busca);
    setBuscaDigitada(estado.busca);
  }

  const extrasAtivos =
    Number(estado.prioridade !== null) +
    Number(estado.responsavelId !== null) +
    Number(estado.visibilidade !== null) +
    Number(estado.vinculo !== "TODOS");
  const filtrosRecolhidosNoCelular =
    extrasAtivos + Number(estado.status !== "EM_ABERTO") + Number(estado.disciplinaId !== null);

  const ordemAtual = `${estado.ordem}:${estado.sentido}`;

  return (
    <section aria-label="Filtros de apontamentos" className="grid gap-2.5 border-b border-divider p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            aoMudar({ busca: buscaDigitada.trim(), pagina: 1, apontamentoId: null });
          }}
          role="search"
          className="relative flex min-w-0 flex-1 basis-44 items-center"
        >
          <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Buscar apontamentos"
            value={buscaDigitada}
            onChange={({ target }) => setBuscaDigitada(target.value)}
            placeholder="Buscar apontamentos…"
            className="h-11 pr-9 pl-9 md:h-10"
          />
          {buscaDigitada && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => {
                setBuscaDigitada("");
                if (estado.busca !== "") aoMudar({ busca: "", pagina: 1, apontamentoId: null });
              }}
              className="absolute right-2 grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </form>

        <NativeSelect
          aria-label="Filtrar por status"
          value={estado.status}
          onChange={({ target }) =>
            aoMudar({
              status: target.value as FiltroDeStatusDoApontamento,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className={cn("w-full sm:w-auto max-md:[&_select]:h-11", !maisFiltrosAbertos && "max-md:hidden")}
        >
          {OPCOES_STATUS.map((opcao) => (
            <NativeSelectOption key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filtrar por disciplina"
          value={estado.disciplinaId ?? ""}
          onChange={({ target }) =>
            aoMudar({
              disciplinaId: target.value || null,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className={cn("w-full sm:w-auto max-md:[&_select]:h-11", !maisFiltrosAbertos && "max-md:hidden")}
        >
          <NativeSelectOption value="">Todas as disciplinas</NativeSelectOption>
          {disciplinas.map((disciplina) => (
            <NativeSelectOption key={disciplina.id} value={disciplina.id}>
              {disciplina.codigo} · {disciplina.nome}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <Button
          type="button"
          variant="outline"
          aria-expanded={maisFiltrosAbertos}
          onClick={() => setMaisFiltrosAbertos((aberto) => !aberto)}
          className="h-11 md:hidden"
        >
          <SlidersHorizontal aria-hidden />
          Filtros{filtrosRecolhidosNoCelular > 0 ? ` (${filtrosRecolhidosNoCelular})` : ""}
        </Button>

        {temFiltros && (
          <Button
            type="button"
            variant="ghost"
            onClick={aoLimpar}
            className="h-11 text-primary md:h-10"
          >
            <RotateCcw aria-hidden />
            Limpar filtros
          </Button>
        )}
      </div>

      <div
        className={cn(
          "flex flex-wrap items-center gap-2",
          !maisFiltrosAbertos && "max-md:hidden",
        )}
      >
        <NativeSelect
          aria-label="Filtrar por prioridade"
          value={estado.prioridade ?? ""}
          onChange={({ target }) =>
            aoMudar({
              prioridade: (target.value || null) as PrioridadeDoApontamento | null,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className="w-full sm:w-auto max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="">Todas as prioridades</NativeSelectOption>
          <NativeSelectOption value="ALTA">Prioridade Alta</NativeSelectOption>
          <NativeSelectOption value="MEDIA">Prioridade Média</NativeSelectOption>
          <NativeSelectOption value="BAIXA">Prioridade Baixa</NativeSelectOption>
        </NativeSelect>

        <NativeSelect
          aria-label="Filtrar por responsável"
          value={estado.responsavelId ?? ""}
          onChange={({ target }) =>
            aoMudar({
              responsavelId: target.value || null,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className="w-full sm:w-auto max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="">Todos os responsáveis</NativeSelectOption>
          {responsaveis.map((pessoa) => (
            <NativeSelectOption key={pessoa.usuarioId} value={pessoa.usuarioId}>
              {pessoa.nome}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filtrar por visibilidade"
          value={estado.visibilidade ?? ""}
          onChange={({ target }) =>
            aoMudar({
              visibilidade: (target.value || null) as VisibilidadeDoApontamento | null,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className="w-full sm:w-auto max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="">Todas as visibilidades</NativeSelectOption>
          <NativeSelectOption value="INTERNO">Interno</NativeSelectOption>
          <NativeSelectOption value="EQUIPES_SELECIONADAS">Equipes escolhidas</NativeSelectOption>
          <NativeSelectOption value="TODAS_EQUIPES">Todas as equipes</NativeSelectOption>
        </NativeSelect>

        <NativeSelect
          aria-label="Filtrar por vínculo de prancha"
          value={estado.vinculo}
          onChange={({ target }) =>
            aoMudar({
              vinculo: target.value as FiltroDeVinculoPrancha,
              pagina: 1,
              apontamentoId: null,
            })
          }
          className="w-full sm:w-auto max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="TODOS">Com ou sem prancha</NativeSelectOption>
          <NativeSelectOption value="COM_PRANCHA">Com prancha</NativeSelectOption>
          <NativeSelectOption value="AVULSO">Avulsos (sem prancha)</NativeSelectOption>
        </NativeSelect>

        <NativeSelect
          aria-label="Ordenar apontamentos"
          value={OPCOES_ORDEM.some((opcao) => opcao.valor === ordemAtual) ? ordemAtual : "PRAZO:CRESCENTE"}
          onChange={({ target }) => {
            const [ordem, sentido] = target.value.split(":") as [OrdemDeApontamentos, "CRESCENTE" | "DECRESCENTE"];
            aoMudar({ ordem, sentido, pagina: 1 });
          }}
          className="w-full sm:w-auto md:ml-auto max-md:[&_select]:h-11"
        >
          {OPCOES_ORDEM.map((opcao) => (
            <NativeSelectOption key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </section>
  );
}
