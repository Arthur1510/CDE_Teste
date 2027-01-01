"use client";

import { cn } from "cn";
import { Eye, Lock } from "lucide-react";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { VisibilidadeDoApontamento } from "@/core/domain/apontamento";
import {
  descreverQuemVe,
  responsavelEnxergaNaUi,
  type EquipeSimples,
  type ResponsavelNaUi,
} from "./apontamento-tipos";

const OPCOES_MODO: readonly {
  readonly valor: VisibilidadeDoApontamento;
  readonly rotulo: string;
  readonly ajuda: string;
}[] = [
  {
    valor: "INTERNO",
    rotulo: "Interno",
    ajuda: "Só a coordenação e a equipe da disciplina.",
  },
  {
    valor: "EQUIPES_SELECIONADAS",
    rotulo: "Equipes escolhidas",
    ajuda: "Coordenação, equipe da disciplina e as equipes marcadas abaixo.",
  },
  {
    valor: "TODAS_EQUIPES",
    rotulo: "Todas as equipes",
    ajuda: "Coordenação e todas as equipes de projeto.",
  },
];

export interface SeletorDeEquipesVisiveisProps {
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds: readonly string[];
  readonly equipes: readonly EquipeSimples[];
  readonly equipeDaDisciplina: EquipeSimples | null;
  /** Equipe do ator quando projetista; usado na criação para impedir que ele se exclua de outra disciplina. */
  readonly equipeObrigatoriaId?: string | null;
  /** Trava visual e lógica quando ligado a revisão em WIP. */
  readonly bloqueadoEmWip?: boolean;
  readonly motivoDoBloqueio?: string | null;
  readonly desabilitado?: boolean;
  readonly onChange: (visibilidade: VisibilidadeDoApontamento, equipesVisiveisIds: string[]) => void;
  /** Quando presente (edição de visibilidade), avisa e pede novo responsável se o atual ficar de fora. */
  readonly responsavelAtual?: { readonly id: string; readonly nome: string; readonly equipeId: string | null } | null;
  readonly responsaveisElegiveis?: readonly ResponsavelNaUi[];
  readonly novoResponsavelId?: string;
  readonly onNovoResponsavelChange?: (usuarioId: string) => void;
}

export function SeletorDeEquipesVisiveis({
  visibilidade,
  equipesVisiveisIds,
  equipes,
  equipeDaDisciplina,
  equipeObrigatoriaId = null,
  bloqueadoEmWip = false,
  motivoDoBloqueio = null,
  desabilitado = false,
  onChange,
  responsavelAtual = null,
  responsaveisElegiveis = [],
  novoResponsavelId = "",
  onNovoResponsavelChange,
}: SeletorDeEquipesVisiveisProps) {
  const grupoId = useId();
  const respSelectId = useId();

  const atorDeOutraEquipe =
    equipeObrigatoriaId !== null && equipeObrigatoriaId !== equipeDaDisciplina?.id;

  const modoEfetivo: VisibilidadeDoApontamento = bloqueadoEmWip ? "INTERNO" : visibilidade;
  const idsEfetivos = bloqueadoEmWip ? [] : equipesVisiveisIds;

  const equipesMarcadas = equipes.filter((equipe) => idsEfetivos.includes(equipe.id));
  const quemVe = descreverQuemVe(modoEfetivo, equipeDaDisciplina?.nome ?? null, equipesMarcadas);

  const responsavelAtualFicouFora =
    responsavelAtual !== null &&
    !responsavelEnxergaNaUi(
      { equipeId: responsavelAtual.equipeId },
      equipeDaDisciplina?.id ?? null,
      modoEfetivo,
      idsEfetivos,
    );

  const elegiveisNaNovaVisibilidade = responsavelAtualFicouFora
    ? responsaveisElegiveis.filter((pessoa) =>
        responsavelEnxergaNaUi(pessoa, equipeDaDisciplina?.id ?? null, modoEfetivo, idsEfetivos),
      )
    : [];

  function selecionarModo(novoModo: VisibilidadeDoApontamento) {
    if (desabilitado || bloqueadoEmWip) return;
    if (novoModo === "INTERNO" && atorDeOutraEquipe) return;
    if (novoModo === "EQUIPES_SELECIONADAS") {
      const iniciais = [...idsEfetivos];
      if (atorDeOutraEquipe && equipeObrigatoriaId && !iniciais.includes(equipeObrigatoriaId)) {
        iniciais.push(equipeObrigatoriaId);
      }
      onChange("EQUIPES_SELECIONADAS", iniciais);
      return;
    }
    onChange(novoModo, []);
  }

  function alternarEquipe(equipeId: string, marcada: boolean) {
    if (desabilitado || bloqueadoEmWip) return;
    if (equipeId === equipeDaDisciplina?.id) return;
    if (!marcada && atorDeOutraEquipe && equipeId === equipeObrigatoriaId) return;
    const proximas = marcada
      ? [...new Set([...idsEfetivos, equipeId])]
      : idsEfetivos.filter((id) => id !== equipeId);
    onChange("EQUIPES_SELECIONADAS", proximas);
  }

  return (
    <fieldset className="grid min-w-0 gap-3" disabled={desabilitado}>
      <legend className="text-sm font-semibold text-foreground">Quem vê</legend>

      <div className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-xs text-foreground">
        <Eye aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0">
          <span className="font-semibold">Quem vê: </span>
          <span className="wrap-anywhere text-muted-foreground">{quemVe}</span>
        </div>
      </div>

      {bloqueadoEmWip ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg bg-status-wip-bg px-3 py-2 text-xs text-status-wip-fg"
        >
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0">
            {motivoDoBloqueio ??
              "Enquanto a revisão estiver em WIP, o apontamento fica interno. Escolha outras equipes ao pedir aprovação."}
          </p>
        </div>
      ) : (
        <div className="grid gap-2" role="radiogroup" aria-label="Modo de visibilidade">
          {OPCOES_MODO.map((opcao) => {
            const indisponivel = opcao.valor === "INTERNO" && atorDeOutraEquipe;
            const selecionado = modoEfetivo === opcao.valor;
            const radioId = `${grupoId}-${opcao.valor}`;
            return (
              <label
                key={opcao.valor}
                htmlFor={radioId}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors",
                  selecionado ? "border-primary bg-selected/50" : "border-input bg-card hover:bg-surface",
                  (desabilitado || indisponivel) && "cursor-not-allowed opacity-60",
                )}
              >
                <input
                  id={radioId}
                  type="radio"
                  name={grupoId}
                  value={opcao.valor}
                  checked={selecionado}
                  disabled={desabilitado || indisponivel}
                  onChange={() => selecionarModo(opcao.valor)}
                  className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
                />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-semibold text-foreground">{opcao.rotulo}</span>
                  <span className="text-xs text-muted-foreground">
                    {indisponivel
                      ? "Disponível apenas para a equipe da disciplina ou coordenação."
                      : opcao.ajuda}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}

      {!bloqueadoEmWip && modoEfetivo === "EQUIPES_SELECIONADAS" && (
        <div className="grid gap-1.5 rounded-lg bg-surface p-3">
          <p className="text-xs font-semibold text-muted-foreground">
            Equipes com acesso (coordenação sempre vê)
          </p>
          {equipes.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma equipe cadastrada neste projeto.</p>
          ) : (
            <ul className="grid gap-1">
              {equipes.map((equipe) => {
                const ehDaDisciplina = equipe.id === equipeDaDisciplina?.id;
                const ehDoAtorFixa = atorDeOutraEquipe && equipe.id === equipeObrigatoriaId;
                const fixa = ehDaDisciplina || ehDoAtorFixa;
                const marcada = fixa || idsEfetivos.includes(equipe.id);
                const checkId = `${grupoId}-eq-${equipe.id}`;
                return (
                  <li key={equipe.id}>
                    <label
                      htmlFor={checkId}
                      className={cn(
                        "flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-1.5 py-1 text-sm",
                        !fixa && "hover:bg-surface",
                        fixa && "cursor-default",
                      )}
                    >
                      <input
                        id={checkId}
                        type="checkbox"
                        checked={marcada}
                        disabled={desabilitado || fixa}
                        onChange={({ target }) => alternarEquipe(equipe.id, target.checked)}
                        className="size-4 shrink-0 rounded-sm accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
                      />
                      <span className="min-w-0 wrap-anywhere text-foreground">{equipe.nome}</span>
                      {ehDaDisciplina && (
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                          equipe da disciplina
                        </span>
                      )}
                      {!ehDaDisciplina && ehDoAtorFixa && (
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">sua equipe</span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {idsEfetivos.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Sem outra equipe marcada, o apontamento fica salvo como Interno.
            </p>
          )}
        </div>
      )}

      {responsavelAtualFicouFora && onNovoResponsavelChange && (
        <div className="grid gap-2 rounded-lg border border-status-wip-fg/40 bg-status-wip-bg p-3">
          <p className="text-xs font-semibold text-status-wip-fg">
            {responsavelAtual.nome} deixará de ver este apontamento. Escolha outro responsável para concluir:
          </p>
          <div className="grid gap-1">
            <Label htmlFor={respSelectId} className="text-xs text-foreground">
              Novo responsável
            </Label>
            <NativeSelect
              id={respSelectId}
              value={novoResponsavelId}
              onChange={({ target }) => onNovoResponsavelChange(target.value)}
              className="w-full bg-card"
            >
              <NativeSelectOption value="">Selecione o novo responsável…</NativeSelectOption>
              {elegiveisNaNovaVisibilidade.map((pessoa) => (
                <NativeSelectOption key={pessoa.usuarioId} value={pessoa.usuarioId}>
                  {pessoa.nome}
                  {pessoa.equipeNome ? ` (${pessoa.equipeNome})` : pessoa.papelNome ? ` (${pessoa.papelNome})` : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
      )}
    </fieldset>
  );
}
