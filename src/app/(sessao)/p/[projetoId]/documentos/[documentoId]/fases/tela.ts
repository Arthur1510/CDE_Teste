import { semInverterDirecao } from "@/components/lib/texto-exibido";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { DocumentoDaPessoa, FaseDaPrancha } from "@/core/use-cases/abrir-documento";
import { enderecoDoDocumento } from "../../endereco";

export interface FaseNaTela {
  readonly chave: string;
  readonly nome: string;
  readonly atual: boolean;
  /** O que "Publicado" quer dizer nela. Nulo se a disciplina não passa por esta fase. */
  readonly publicado: string | null;
  readonly obraRecebe: boolean;
  /** Só as que a pessoa vê, da mais nova à mais antiga. */
  readonly revisoes: readonly { readonly rxx: string; readonly estado: EstadoDaRevisao; readonly endereco: string }[];
}

export interface TelaDeFases {
  readonly titulo: string;
  readonly disciplina: string;
  readonly enderecoDoDocumento: string;
  /** Uma coluna por estado que a pessoa pode ver. */
  readonly estados: readonly EstadoDaRevisao[];
  readonly fases: readonly FaseNaTela[];
}

const mostrarFase = (projetoId: string, fase: FaseDaPrancha): FaseNaTela => ({
  chave: fase.fase.valor,
  nome: fase.fase.nome,
  atual: fase.atual,
  publicado: fase.previstaNaDisciplina ? fase.fase.publicado : null,
  obraRecebe: fase.obraRecebe,
  revisoes: (fase.documento?.revisoes ?? []).map(({ rxx, estado }) => ({
    rxx,
    estado,
    endereco: enderecoDoDocumento(projetoId, fase.documento!.documentoId, { rxx }),
  })),
});

export function montarFases(projetoId: string, documento: DocumentoDaPessoa): TelaDeFases {
  const { documentoId, disciplina, revisoes, numeroExibido, estados, fases } = documento;
  return {
    titulo: semInverterDirecao(revisoes.find(({ numero }) => numero === numeroExibido)!.titulo),
    disciplina: semInverterDirecao(disciplina.nome),
    enderecoDoDocumento: enderecoDoDocumento(projetoId, documentoId),
    estados,
    fases: fases.map((fase) => mostrarFase(projetoId, fase)),
  };
}
