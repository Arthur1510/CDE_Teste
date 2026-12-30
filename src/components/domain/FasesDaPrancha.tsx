import Link from "next/link";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { nomeDoEstado } from "./RevisionStatusBadge";

export interface FaseComPrancha {
  readonly nome: string;
  readonly atual: boolean;
  readonly endereco: string;
  /** A que a página dela abre. */
  readonly revisao: { readonly rxx: string; readonly estado: EstadoDaRevisao };
}

const LINK =
  "inline-flex items-center rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

/** Só as fases em que a pessoa vê alguma revisão: a falta das outras não é explicada aqui. */
export const FasesDaPrancha = ({
  fases,
  enderecoDasFases,
}: {
  fases: readonly FaseComPrancha[];
  enderecoDasFases: string;
}) => (
  <nav aria-label="Fases desta prancha" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
    <span
      aria-hidden
      className="text-muted-foreground max-md:basis-full max-md:pt-1 max-md:text-sm max-md:font-semibold max-md:text-foreground"
    >
      Fases desta prancha:
    </span>
    {fases.map(({ nome, atual, endereco, revisao }) =>
      atual ? (
        <span key={nome} aria-current="page" className="font-bold">
          {nome}
        </span>
      ) : (
        <Link key={nome} href={endereco} prefetch={false} className={LINK}>
          <span>
            {nome}, <span className="font-mono">{revisao.rxx}</span> {nomeDoEstado(revisao.estado)}
          </span>
        </Link>
      ),
    )}
    <Link href={enderecoDasFases} prefetch={false} className={LINK}>
      Entender fases e estados
    </Link>
  </nav>
);
