import type { DocumentoDaPessoa } from "@/core/use-cases/abrir-documento";
import type { Contexto } from "@/core/use-cases/contexto";
import { prepararDecisao, type DecisaoPreparada } from "@/core/use-cases/preparar-decisao";

/** As que a pessoa pode tomar neste documento: no máximo duas, a do pedido e a de publicar. Vazia para quem não decide. */
export async function prepararDecisoes(
  sessao: Contexto,
  projetoId: string,
  { revisoes }: Pick<DocumentoDaPessoa, "revisoes">,
): Promise<DecisaoPreparada[]> {
  const decididas = revisoes.filter(({ allowedActions: { aprovar, publicar } }) => aprovar.permitida || publicar.permitida);
  const preparadas: DecisaoPreparada[] = [];
  for (const { id } of decididas) {
    const preparada = await prepararDecisao(sessao, { projetoId, revisaoId: id });
    if (preparada) preparadas.push(preparada);
  }
  return preparadas;
}
