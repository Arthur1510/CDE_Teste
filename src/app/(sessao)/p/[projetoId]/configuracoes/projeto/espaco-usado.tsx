import { cn } from "cn";
import { Cartao, TituloDoCartao } from "@/components/domain/Cartao";
import { formatarTamanho } from "@/components/lib/texto-exibido";
import type { UsoDoEspaco } from "@/core/domain/envio";
import { Aviso } from "../aviso";

const formatar = (bytes: number) => formatarTamanho(bytes, 1000);

export function EspacoUsado({ espaco: { emUso, total, livre, percentual, emAlerta } }: { espaco: UsoDoEspaco }) {
  const preenchido = Math.min(percentual, 100);
  return (
    <Cartao role="region" aria-labelledby="espaco-usado" className="grid gap-3">
      <TituloDoCartao id="espaco-usado">Espaço usado</TituloDoCartao>
      <div
        role="meter"
        aria-labelledby="espaco-usado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={preenchido}
        aria-valuetext={`${percentual}%`}
        className="h-2.5 overflow-hidden rounded bg-divider"
      >
        <div className={cn("h-full bg-primary", emUso > 0 && "min-w-1")} style={{ width: `${preenchido}%` }} />
      </div>
      <p className="tabular-nums">
        <span className="font-semibold">{formatar(emUso)}</span> de {formatar(total)} ({percentual}%), somando todos os
        projetos.
      </p>
      {emAlerta && (
        <Aviso>
          O espaço está acabando: restam {formatar(livre)}. Arquivos que não couberem serão recusados, em qualquer projeto.
        </Aviso>
      )}
    </Cartao>
  );
}
