import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";
import type { EstadoDaRevisao, Vigencia } from "@/core/domain/documento";
import { RevisionStatusBadge } from "./RevisionStatusBadge";
import { VigenciaBadge } from "./VigenciaBadge";

export interface RevisaoNoHistorico<Arquivo> {
  /** Como `R02`. */
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  readonly data: string;
  readonly arquivos: readonly Arquivo[];
  /** Presente onde escolher uma revisão a abre. */
  readonly endereco?: string;
  /** A que está na tela. */
  readonly aberta?: boolean;
  /** Ausente com uma só e para quem não pode saber que há outras. Da mais nova à mais antiga. */
  readonly versoes?: {
    readonly atual: string;
    readonly anteriores: readonly { readonly nome: string; readonly data: string; readonly arquivos: readonly Arquivo[] }[];
  };
}

const NUMERO = "font-mono font-semibold";

/** `baixar` recebe de quem são os arquivos, como `R02` ou `R02 v1`, para os botões de cada uma terem nomes diferentes. */
export function HistoricoRevisoes<Arquivo>({
  revisoes,
  baixar,
}: {
  revisoes: readonly RevisaoNoHistorico<Arquivo>[];
  baixar: (arquivos: readonly Arquivo[], de: string) => ReactNode;
}) {
  return (
    <ul className="grid divide-y divide-divider">
      {revisoes.map(({ rxx, estado, vigencia, data, arquivos, endereco, aberta, versoes }) => (
        <li key={rxx} aria-current={aberta ? "true" : undefined} className="grid gap-2 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {endereco && !aberta ? (
              <Link
                href={endereco}
                prefetch={false}
                aria-label={`Abrir a ${rxx}`}
                className={cn(
                  NUMERO,
                  "inline-flex items-center rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11 max-md:min-w-11",
                )}
              >
                {rxx}
              </Link>
            ) : (
              <span className={NUMERO}>{rxx}</span>
            )}
            {versoes && <span className="font-mono text-xs text-muted-foreground">{versoes.atual}</span>}
            <RevisionStatusBadge estado={estado} />
            {vigencia && <VigenciaBadge vigencia={vigencia} />}
            {aberta && <span className="text-xs text-muted-foreground">Na tela</span>}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">{data}</p>
          {baixar(arquivos, rxx)}
          {versoes && (
            <ul aria-label={`Versões anteriores da ${rxx}`} className="grid gap-3 border-l pl-4">
              {versoes.anteriores.map((versao) => (
                <li key={versao.nome} className="grid gap-2">
                  <p className="text-xs text-muted-foreground tabular-nums">
                    <span className="font-mono">{versao.nome}</span> · {versao.data}
                  </p>
                  {baixar(versao.arquivos, `${rxx} ${versao.nome}`)}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
