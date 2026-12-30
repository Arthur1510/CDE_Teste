import Link from "next/link";
import type { Vigencia } from "@/core/domain/documento";

/** Só texto, para não competir com o estado. Nula no WIP, que ainda não vale nem deixou de valer. */
export function VigenciaBadge({
  vigencia,
  atual,
}: {
  vigencia: Vigencia | null;
  /** Para onde ir a partir de uma substituída. */
  atual?: { readonly rxx: string; readonly endereco: string } | null;
}) {
  if (vigencia === null) return <span aria-hidden>—</span>;
  if (vigencia === "VIGENTE") {
    return <span className="text-xs font-semibold whitespace-nowrap text-status-publicado-fg">Vigente</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <span className="whitespace-nowrap">Substituída</span>
      {atual && (
        <Link
          href={atual.endereco}
          prefetch={false}
          className="inline-flex items-center rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11"
        >
          <span>
            Ver a atual, <span className="font-mono">{atual.rxx}</span>
          </span>
        </Link>
      )}
    </span>
  );
}
