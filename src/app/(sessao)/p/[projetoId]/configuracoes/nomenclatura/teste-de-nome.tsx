"use client";

import { cn } from "cn";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { TituloDoCartao } from "@/components/domain/Cartao";
import { Campo, Formulario } from "@/components/domain/Formulario";
import type { DefinicaoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import type { NomeTestado } from "@/core/use-cases/testar-nome";
import { testarNome } from "../actions";

export function TesteDeNome({ projetoId, definicao }: { projetoId: string; definicao: DefinicaoDoPadrao }) {
  const [teste, setTeste] = useState<{ padrao: string; leitura: NomeTestado } | null>(null);
  const padrao = JSON.stringify(definicao);
  // O resultado de um padrão que já mudou na tela enganaria.
  const leitura = teste?.padrao === padrao ? teste.leitura : null;

  return (
    <section aria-labelledby="teste" className="grid gap-3">
      <TituloDoCartao id="teste">Testar um nome</TituloDoCartao>
      <Formulario
        rotulo="Testar nome"
        secundario
        enviar={async ({ nome }) => {
          const resultado = await testarNome({ projetoId, nome, definicao });
          if (resultado.ok || !resultado.erro.campo) return resultado;
          // O campo recusado é do padrão, no outro formulário.
          const mensagem = `Corrija o padrão antes de testar. ${resultado.erro.mensagem}`;
          return { ok: false, erro: { ...resultado.erro, mensagem, campo: undefined } };
        }}
        aoConcluir={(lida) => setTeste({ padrao, leitura: lida })}
      >
        <Campo
          nome="nome"
          rotulo="Nome do arquivo"
          ajuda="Usa o que está na tela, mesmo antes de salvar. Nada é gravado."
          autoComplete="off"
          spellCheck={false}
          onChange={() => setTeste(null)}
        />
      </Formulario>
      <div role="status">{leitura && <Resultado leitura={leitura} />}</div>
    </section>
  );
}

function Resultado({ leitura: { camposEsperados, camposEncontrados, campos, documento, avisos } }: { leitura: NomeTestado }) {
  if (camposEsperados !== camposEncontrados) {
    return (
      <p className="rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg">
        O padrão tem {camposEsperados} campos, e este nome tem {camposEncontrados}. Confira o separador e se falta ou
        sobra algum campo.
      </p>
    );
  }
  return (
    <div className="grid gap-3">
      <p className="text-base font-bold">{documento ? "Nome aceito" : "Nome recusado"}</p>
      <ul aria-label="Resultado de cada campo" className="grid gap-1">
        {campos.map(({ nome, valor, significado, problema }) => (
          <li
            key={nome}
            className={cn(
              "grid grid-cols-[1rem_1fr] gap-x-2.5 rounded-lg px-3 py-2",
              problema && "bg-validation-error-bg text-validation-error-fg",
            )}
          >
            {problema ? (
              <CircleX aria-hidden className="mt-0.5 size-4" />
            ) : (
              <CircleCheck aria-hidden className="mt-0.5 size-4 text-status-publicado-fg" />
            )}
            <div className="min-w-0 wrap-anywhere">
              <p>
                <span className="font-semibold">{nome}</span> <span className="font-mono text-xs">{valor}</span>
              </p>
              <p className={problema ? "text-xs" : "text-xs text-muted-foreground"}>
                {problema ?? (significado ? `Válido: ${significado}` : "Válido")}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {avisos.map((aviso) => (
        <p key={aviso} className="flex gap-2 rounded-lg bg-status-wip-bg px-3 py-2 text-status-wip-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {aviso}
        </p>
      ))}
    </div>
  );
}
