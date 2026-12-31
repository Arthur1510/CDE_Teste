"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { ArvorePastas } from "@/components/domain/ArvorePastas";
import { TituloDoCartao } from "@/components/domain/Cartao";
import { Formulario, GrupoDeCampos } from "@/components/domain/Formulario";
import {
  ORDENS,
  previaDaArvore,
  type EstruturaPastas,
  type OrdemDosNiveis,
  type TravaDasFases,
} from "@/core/domain/estrutura-pastas";
import { OPCOES_DE_FASE, type Fase } from "@/core/domain/fase";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { LinkDeTexto } from "../../../../../(conta)/partes";
import { definirEstruturaPastas } from "../actions";
import { Aviso } from "../aviso";
import { DuasColunas } from "../duas-colunas";

const NOMES_DAS_ORDENS: Readonly<Record<OrdemDosNiveis, string>> = {
  DISCIPLINA_FASE: "Disciplina, depois fase",
  FASE_DISCIPLINA: "Fase, depois disciplina",
};

interface DisciplinaNaGrade {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
}

const alternar = (fases: readonly Fase[], fase: Fase, marcada: boolean) =>
  marcada ? [...fases, fase] : fases.filter((outra) => outra !== fase);

export function Pastas({
  projetoId,
  definir,
  estrutura,
  trava,
  disciplinas,
  abaDisciplinas,
}: {
  projetoId: string;
  definir: EstadoDaAcao;
  estrutura: EstruturaPastas;
  /** Nula se nenhuma fase tem documentos. */
  trava: TravaDasFases | null;
  disciplinas: readonly DisciplinaNaGrade[];
  abaDisciplinas: string;
}) {
  const router = useRouter();
  const [naTela, setNaTela] = useState(estrutura);
  const [salvando, marcarSalvando] = useOptimistic(false);
  // Uma versão mais nova que a da tela é de outra pessoa e traz o seu conteúdo: salvar a grade antiga com o número dela
  // apagaria a mudança. Durante o salvamento, ainda não se sabe se ela é a que está sendo salva.
  if (!salvando && estrutura.versao > naTela.versao) setNaTela(estrutura);
  const { ordem, fasesDaObra, fasesPorDisciplina } = naTela;
  const previa = previaDaArvore(naTela, disciplinas);

  return (
    <DuasColunas
      rotuloDaLateral="Prévia das pastas"
      lateral={
        <section className="grid gap-2">
          <TituloDoCartao>Prévia</TituloDoCartao>
          {previa.length > 0 ? (
            <ArvorePastas rotulo="Prévia das pastas" pastas={previa} />
          ) : (
            <p className="text-muted-foreground">Nenhuma pasta, por enquanto.</p>
          )}
        </section>
      }
    >
      {definir.permitida && (
        <Formulario
          rotulo="Salvar pastas"
          acaoSempreVisivel
          enviar={async () => {
            marcarSalvando(true);
            const resultado = await definirEstruturaPastas({
              projetoId,
              versaoBase: naTela.versao,
              ordem,
              fasesDaObra,
              fasesPorDisciplina: disciplinas.map(({ id }) => ({
                disciplinaId: id,
                fases: fasesPorDisciplina[id] ?? [],
              })),
            });
            // Um conflito em um campo é uma trava, de um documento que chegou depois: a tela passa a mostrá-la.
            if (!resultado.ok && resultado.erro.codigo === "CONFLITO" && resultado.erro.campo) router.refresh();
            return resultado;
          }}
          aoConcluir={(versao) => {
            setNaTela((atual) => ({ ...atual, versao }));
            toast.success("Pastas salvas");
            router.refresh();
          }}
        >
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <GrupoDeCampos emCartao nome="ordem" rotulo="Ordem dos níveis">
              <div className="flex flex-wrap gap-x-6">
                {ORDENS.map((opcao) => (
                  <label key={opcao} className="flex min-h-11 items-center gap-2 md:min-h-8">
                    <input
                      type="radio"
                      name="opcao-de-ordem"
                      checked={ordem === opcao}
                      onChange={() => setNaTela((atual) => ({ ...atual, ordem: opcao }))}
                      className="size-4.5 shrink-0 accent-primary"
                    />
                    {NOMES_DAS_ORDENS[opcao]}
                  </label>
                ))}
              </div>
            </GrupoDeCampos>

            <GrupoDeCampos
              emCartao
              nome="fases"
              rotulo="Fases de cada disciplina"
              ajuda="Só as fases marcadas viram pasta. Cada disciplina precisa de ao menos uma."
            >
              {disciplinas.length > 0 ? (
                <Grade
                  disciplinas={disciplinas}
                  fasesPorDisciplina={fasesPorDisciplina}
                  trava={trava}
                  aoMudar={(id, fases) =>
                    setNaTela((atual) => ({
                      ...atual,
                      fasesPorDisciplina: { ...atual.fasesPorDisciplina, [id]: fases },
                    }))
                  }
                />
              ) : (
                <p className="text-muted-foreground">
                  Ainda não há disciplinas. Cadastre em <LinkDeTexto href={abaDisciplinas}>Disciplinas</LinkDeTexto>.
                </p>
              )}
            </GrupoDeCampos>

            <GrupoDeCampos
              emCartao
              nome="fasesDaObra"
              rotulo="Fases que a obra recebe"
              ajuda="Nas outras fases, publicar libera o documento para o cliente e as equipes, mas não para a obra."
            >
              <div className="flex flex-wrap gap-x-6">
                {OPCOES_DE_FASE.map(({ valor, nome }) => (
                  <label key={valor} className="flex min-h-11 items-center gap-2 md:min-h-8">
                    <input
                      type="checkbox"
                      checked={fasesDaObra.includes(valor)}
                      onChange={({ target }) =>
                        setNaTela((atual) => ({
                          ...atual,
                          fasesDaObra: alternar(atual.fasesDaObra, valor, target.checked),
                        }))
                      }
                      className="size-4.5 shrink-0 accent-primary"
                    />
                    {nome}
                  </label>
                ))}
              </div>
              <Aviso>
                A mudança também alcança o que já foi
                publicado: a obra passa a ver as fases marcadas e deixa de ver as desmarcadas.
              </Aviso>
            </GrupoDeCampos>
          </div>
        </Formulario>
      )}
    </DuasColunas>
  );
}

function Grade({
  disciplinas,
  fasesPorDisciplina,
  trava,
  aoMudar,
}: {
  disciplinas: readonly DisciplinaNaGrade[];
  fasesPorDisciplina: EstruturaPastas["fasesPorDisciplina"];
  trava: TravaDasFases | null;
  aoMudar: (disciplinaId: string, fases: readonly Fase[]) => void;
}) {
  const idDoMotivo = useId();
  return (
    <>
      {trava && (
        <p id={idDoMotivo} className="flex gap-1.5">
          <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          {trava.motivo}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-2 text-left font-bold">
                Disciplina
              </th>
              {OPCOES_DE_FASE.map(({ valor, nome }) => (
                <th key={valor} scope="col" className="px-1.5 py-2 font-bold">
                  {nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {disciplinas.map(({ id, codigo, nome }) => {
              const fases = fasesPorDisciplina[id] ?? [];
              return (
                <tr key={id} className="border-b border-divider last:border-b-0 md:h-11">
                  <th scope="row" className="min-w-32 pr-2 text-left font-normal wrap-break-word md:min-w-40">
                    <span className="font-mono text-xs">{codigo}</span> {nome}
                  </th>
                  {OPCOES_DE_FASE.map(({ valor, nome: fase }) => {
                    const marcada = fases.includes(valor);
                    // A desmarcada antes de o documento chegar precisa poder voltar.
                    const travada = marcada && (trava?.fasesPorDisciplina[id]?.includes(valor) ?? false);
                    return (
                      <td key={valor} className="text-center">
                        <label className="flex min-h-11 items-center justify-center md:min-h-10">
                          <span className="relative flex">
                            <input
                              type="checkbox"
                              aria-label={`${fase} em ${nome}`}
                              // `disabled` a tiraria do alcance do teclado, com o motivo junto.
                              aria-disabled={travada || undefined}
                              aria-describedby={travada ? idDoMotivo : undefined}
                              checked={marcada}
                              onChange={({ target }) => {
                                if (!travada) aoMudar(id, alternar(fases, valor, target.checked));
                              }}
                              className="size-4.5 shrink-0 accent-primary aria-disabled:cursor-not-allowed aria-disabled:accent-muted-foreground"
                            />
                            {travada && (
                              <Lock
                                aria-hidden
                                className="absolute top-1/2 left-full ml-1 size-3 -translate-y-1/2 text-muted-foreground"
                              />
                            )}
                          </span>
                        </label>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
