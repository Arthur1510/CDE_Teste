import { Folder } from "lucide-react";
import type { PastaDaArvore } from "@/core/domain/estrutura-pastas";

/** Só leitura, com todos os níveis abertos. */
export function ArvorePastas({ rotulo, pastas }: { rotulo?: string; pastas: readonly PastaDaArvore[] }) {
  return (
    <ul aria-label={rotulo} className="grid gap-0.5">
      {pastas.map(({ chave, nome, codigo, pastas: filhas }) => (
        <li key={chave} className="grid gap-0.5">
          <span className="flex min-h-7 items-center gap-2">
            <Folder aria-hidden className="size-4 shrink-0 fill-current text-primary in-[ul_ul]:fill-none in-[ul_ul]:text-muted-foreground" />
            {codigo && <span className="font-mono text-xs">{codigo}</span>}
            <span className="min-w-0 wrap-anywhere">{nome}</span>
          </span>
          {filhas.length > 0 && (
            <div className="ml-2 border-l pl-4">
              <ArvorePastas pastas={filhas} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
