import type { Disciplina } from "./disciplina";
import type { Documento } from "./documento";
import { conflito, invalido, naoEncontrado } from "./erros";
import { descreverFase, FASES, lerFases, type Fase } from "./fase";

export const ORDENS = ["DISCIPLINA_FASE", "FASE_DISCIPLINA"] as const;
export type OrdemDosNiveis = (typeof ORDENS)[number];

export interface EstruturaPastas {
  readonly projetoId: string;
  /** Avança também quando uma disciplina entra ou sai, para que uma grade aberta antes disso não seja salva. */
  readonly versao: number;
  readonly ordem: OrdemDosNiveis;
  readonly fasesDaObra: readonly Fase[];
  /** Por `id` da disciplina. */
  readonly fasesPorDisciplina: Readonly<Record<string, readonly Fase[]>>;
}

/** Os valores crus de um formulário. Disciplina ausente conta como sem nenhuma fase. */
export interface EstruturaInformada {
  readonly ordem: string;
  readonly fasesDaObra: readonly string[];
  readonly fasesPorDisciplina: readonly { readonly disciplinaId: string; readonly fases: readonly string[] }[];
}

const FASES_DE_DISCIPLINA_NOVA: readonly Fase[] = FASES.filter((fase) => fase !== "LEGAL");

const fasesIniciais = (disciplinas: readonly Disciplina[]) =>
  Object.fromEntries(disciplinas.map(({ id }) => [id, FASES_DE_DISCIPLINA_NOVA]));

/** A migração da F01 grava esta mesma estrutura, em SQL, nos projetos que já existiam. */
export const estruturaInicial = (projetoId: string, disciplinas: readonly Disciplina[]): EstruturaPastas => ({
  projetoId,
  versao: 1,
  ordem: "DISCIPLINA_FASE",
  fasesDaObra: ["EXECUTIVO"],
  fasesPorDisciplina: fasesIniciais(disciplinas),
});

export const acrescentarDisciplinas = (
  estrutura: EstruturaPastas,
  novas: readonly Disciplina[],
): EstruturaPastas => ({
  ...estrutura,
  versao: estrutura.versao + 1,
  fasesPorDisciplina: { ...estrutura.fasesPorDisciplina, ...fasesIniciais(novas) },
});

export const retirarDisciplina = (estrutura: EstruturaPastas, { id }: Disciplina): EstruturaPastas => ({
  ...estrutura,
  versao: estrutura.versao + 1,
  fasesPorDisciplina: Object.fromEntries(
    Object.entries(estrutura.fasesPorDisciplina).filter(([disciplinaId]) => disciplinaId !== id),
  ),
});

function lerGrade(
  informada: EstruturaInformada["fasesPorDisciplina"],
  disciplinas: readonly Disciplina[],
): Record<string, Fase[]> {
  if (informada.some(({ disciplinaId }) => !disciplinas.some(({ id }) => id === disciplinaId))) throw naoEncontrado();
  return Object.fromEntries(
    disciplinas.map(({ id, nome, codigo }) => {
      const campo = `fases.${id}`;
      const linhas = informada.filter(({ disciplinaId }) => disciplinaId === id);
      const fases = lerFases(
        linhas.flatMap((linha) => linha.fases),
        campo,
      );
      if (fases.length === 0) throw invalido(`Marque ao menos uma fase para ${nome} (${codigo}).`, campo);
      return [id, fases];
    }),
  );
}

const mesmasFases = (umas: readonly Fase[] = [], outras: readonly Fase[] = []) => umas.join() === outras.join();

/** Um par em que há ao menos um documento. */
export type FaseComDocumentos = Pick<Documento, "disciplinaId" | "fase">;

export const motivoParaManterFase = (
  { id, nome }: Pick<Disciplina, "id" | "nome">,
  fase: Fase,
  comDocumentos: readonly FaseComDocumentos[],
): string | null =>
  comDocumentos.some((par) => par.disciplinaId === id && par.fase === fase)
    ? `A fase ${descreverFase(fase).nome} de ${nome} já tem documentos enviados e não pode ser desmarcada.`
    : null;

export interface TravaDasFases {
  /** Um só para todas: a tela o mostra uma vez, junto da grade. */
  readonly motivo: string;
  /** Por `id` da disciplina, só as que têm alguma. */
  readonly fasesPorDisciplina: Readonly<Record<string, readonly Fase[]>>;
}

/** As que não podem ser desmarcadas. Nula se não há nenhuma. */
export function travaDasFases(comDocumentos: readonly FaseComDocumentos[]): TravaDasFases | null {
  if (comDocumentos.length === 0) return null;
  return {
    motivo: "As fases com cadeado já têm documentos enviados e não podem ser desmarcadas.",
    fasesPorDisciplina: Object.fromEntries(
      comDocumentos.map(({ disciplinaId }) => [
        disciplinaId,
        FASES.filter((fase) => comDocumentos.some((par) => par.disciplinaId === disciplinaId && par.fase === fase)),
      ]),
    ),
  };
}

function conferirFasesDesmarcadas(
  fasesPorDisciplina: Readonly<Record<string, readonly Fase[]>>,
  disciplinas: readonly Disciplina[],
  comDocumentos: readonly FaseComDocumentos[],
): void {
  for (const disciplina of disciplinas) {
    for (const fase of FASES.filter((opcao) => !fasesPorDisciplina[disciplina.id].includes(opcao))) {
      const motivo = motivoParaManterFase(disciplina, fase, comDocumentos);
      if (motivo) throw conflito(motivo, `fases.${disciplina.id}`);
    }
  }
}

/**
 * Nula se nada mudou. `atual`, `disciplinas` e `comDocumentos` precisam ter sido lidas depois de
 * `IProjetoRepository.bloquear`.
 */
export function proximaEstrutura(
  atual: EstruturaPastas,
  informada: EstruturaInformada,
  versaoBase: number,
  disciplinas: readonly Disciplina[],
  comDocumentos: readonly FaseComDocumentos[] = [],
): EstruturaPastas | null {
  if (versaoBase !== atual.versao) {
    throw conflito("Outra pessoa mudou as pastas ou as disciplinas. Recarregue a página para ver a versão atual.");
  }
  const ordem = ORDENS.find((opcao) => opcao === informada.ordem);
  if (!ordem) throw invalido("Escolha uma das ordens da lista.", "ordem");
  const fasesPorDisciplina = lerGrade(informada.fasesPorDisciplina, disciplinas);
  const fasesDaObra = lerFases(informada.fasesDaObra, "fasesDaObra");
  if (fasesDaObra.length === 0) throw invalido("Marque ao menos uma fase para a obra receber.", "fasesDaObra");
  conferirFasesDesmarcadas(fasesPorDisciplina, disciplinas, comDocumentos);

  const mudou =
    ordem !== atual.ordem ||
    !mesmasFases(fasesDaObra, atual.fasesDaObra) ||
    disciplinas.some(({ id }) => !mesmasFases(fasesPorDisciplina[id], atual.fasesPorDisciplina[id]));
  return mudou ? { projetoId: atual.projetoId, versao: atual.versao + 1, ordem, fasesDaObra, fasesPorDisciplina } : null;
}

export interface PastaDaArvore {
  /** Única entre as irmãs. */
  readonly chave: string;
  readonly nome: string;
  /** Só nas pastas de disciplina. */
  readonly codigo?: string;
  readonly pastas: readonly PastaDaArvore[];
}

/** Os dois níveis gerais, como aparecerão em Documentos. Só fases marcadas viram pasta. */
export function previaDaArvore(
  { ordem, fasesPorDisciplina }: Pick<EstruturaPastas, "ordem" | "fasesPorDisciplina">,
  disciplinas: readonly Pick<Disciplina, "id" | "codigo" | "nome">[],
): PastaDaArvore[] {
  const temFase = (disciplinaId: string, fase: Fase) => fasesPorDisciplina[disciplinaId]?.includes(fase) ?? false;
  const daFase = (fase: Fase, pastas: PastaDaArvore[] = []) => ({ chave: fase, nome: descreverFase(fase).nome, pastas });
  const daDisciplina = (
    { id, codigo, nome }: Pick<Disciplina, "id" | "codigo" | "nome">,
    pastas: PastaDaArvore[] = [],
  ) => ({ chave: id, nome, codigo, pastas });

  const arvore =
    ordem === "DISCIPLINA_FASE"
      ? disciplinas.map((disciplina) =>
          daDisciplina(
            disciplina,
            FASES.filter((fase) => temFase(disciplina.id, fase)).map((fase) => daFase(fase)),
          ),
        )
      : FASES.map((fase) =>
          daFase(
            fase,
            disciplinas.filter(({ id }) => temFase(id, fase)).map((disciplina) => daDisciplina(disciplina)),
          ),
        );
  return arvore.filter(({ pastas }) => pastas.length > 0);
}
