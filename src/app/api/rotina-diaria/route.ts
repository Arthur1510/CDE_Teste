import { createHash, timingSafeEqual } from "node:crypto";
import { enderecoDoDestino, enderecoDosAvisos } from "@/app/(sessao)/p/[projetoId]/avisos/endereco";
import { CARTAO_DOS_AVISOS_POR_EMAIL } from "@/components/lib/avisos-por-email";
import { enviarResumoDiario } from "@/core/use-cases/enviar-resumo-diario";
import { criarContainerDaRotina, segredoDaRotina } from "@/infra/container";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Em segundos. O resumo para sozinho antes disso. */
export const maxDuration = 300;

const SEM_CACHE = { "Cache-Control": "no-store" };

const resumoDe = (texto: string) => createHash("sha256").update(texto).digest();

/** Os resumos têm sempre o mesmo tamanho: nem o tempo nem um erro dizem quanto do segredo foi acertado. */
function autorizada(requisicao: Request): boolean {
  const segredo = segredoDaRotina();
  if (segredo === null) return false;
  return timingSafeEqual(resumoDe(requisicao.headers.get("authorization") ?? ""), resumoDe(`Bearer ${segredo}`));
}

/** Só a mensagem, que o banco e o e-mail já entregam sem dados de ninguém: o erro inteiro poderia trazê-los. */
const relatar = (falha: unknown) =>
  console.error("Falha no resumo diário de uma pessoa:", falha instanceof Error ? falha.message : "sem mensagem");

/** Chamada pela Vercel uma vez por dia (`vercel.json`). É a única rota sem sessão: o segredo é conferido antes do banco. */
export async function GET(requisicao: Request): Promise<Response> {
  if (!autorizada(requisicao)) return new Response(null, { status: 401, headers: SEM_CACHE });
  const totais = await enviarResumoDiario({
    ...(await criarContainerDaRotina()),
    relogio: () => new Date(),
    caminhos: { destino: enderecoDoDestino, avisos: enderecoDosAvisos, perfil: `/perfil#${CARTAO_DOS_AVISOS_POR_EMAIL}` },
    relatar,
  });
  return Response.json(totais, { headers: SEM_CACHE });
}
