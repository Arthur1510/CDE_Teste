"use client";

import { cn } from "cn";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { TituloDoCartao } from "@/components/domain/Cartao";
import { Campo, Formulario } from "@/components/domain/Formulario";
import type { ResultadoDaAction } from "@/core/domain/erros";
import type { DefinicaoAIdentificar, DocumentoLido } from "@/core/domain/padrao-nomenclatura";
import type { NomeTestado } from "@/core/use-cases/testar-nome";
import { testarNome } from "../actions";

export function TesteDeNome({
  projetoId,
  definicao,
  aoRecusarPadrao,
}: {
  projetoId: string;
  definicao: DefinicaoAIdentificar;
  aoRecusarPadrao: (resultado: ResultadoDaAction<NomeTestado>) => void;
}) {
  const [teste, setTeste] = useState<{ padrao: string; leitura: NomeTestado } | null>(null);
  // Sem o `id`, que salvar acrescenta aos campos novos sem mudar a leitura dos nomes.
  const padrao = JSON.stringify(definicao, (chave, valor: unknown) => (chave === "id" ? undefined : valor));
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
          aoRecusarPadrao(resultado);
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
      <div role="status">
        {leitura && (
          <Resultado leitura={leitura} comDescricao={definicao.campos.some(({ tipo }) => tipo === "DESCRICAO")} />
        )}
      </div>
    </section>
  );
}

function Resultado({
  leitura: { camposEsperados, camposEncontrados, campos, documento, avisos },
  comDescricao,
}: {
  leitura: NomeTestado;
  comDescricao: boolean;
}) {
  if (campos.length === 0) {
    return (
      <p className="rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg">
        O padrão tem {camposEsperados} campos{comDescricao && ", sem contar a descrição"}, e este nome tem{" "}
        {camposEncontrados}. Confira o separador e se falta {!comDescricao && "ou sobra "}algum campo.
      </p>
    );
  }
  return (
    <div className="grid gap-3">
      <p className="text-base font-bold">{documento ? "Nome aceito" : "Nome recusado"}</p>
      {documento && <Identificacao documento={documento} comDescricao={comDescricao} />}
      <ul aria-label="Resultado de cada campo" className="grid gap-1">
        {campos.map(({ tipo, nome, valor, significado, problema }) => (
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
                {problema ??
                  (tipo === "DESCRICAO" && !valor
                    ? "Não está neste nome. É opcional."
                    : significado
                      ? `Válido: ${significado}`
                      : "Válido")}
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

/** O que a F02 usará para reconhecer a nova revisão e manter juntos os arquivos dela. */
function Identificacao({ documento, comDescricao }: { documento: DocumentoLido; comDescricao: boolean }) {
  return (
    <div className="grid gap-2 rounded-lg bg-selected px-3 py-2">
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 wrap-anywhere">
        <dt className="text-xs text-muted-foreground">Documento</dt>
        <dd className="font-mono text-primary-strong">{documento.codigo}</dd>
        <dt className="text-xs text-muted-foreground">Revisão</dt>
        <dd className="font-mono text-primary-strong">{documento.revisao}</dd>
        {comDescricao && (
          <>
            <dt className="text-xs text-muted-foreground">Descrição</dt>
            <dd>{documento.descricao ?? "Sem descrição"}</dd>
          </>
        )}
      </dl>
      <p className="text-xs text-muted-foreground">
        Arquivos com o mesmo documento e a mesma revisão ficam juntos{comDescricao && ", mesmo com descrições diferentes"}.
      </p>
    </div>
  );
}
