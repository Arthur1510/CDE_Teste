"use client";

import { cn } from "cn";
import { ChevronDown, Download } from "lucide-react";
import { useRef, useState, useTransition, type MouseEvent } from "react";
import type { ArquivoParaBaixar, PedidoDeDownload } from "@/components/domain/HistoricoRevisoes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CodigoDeErro } from "@/core/domain/erros";
import { baixarArquivo } from "./actions";

const SEM_RESPOSTA = "Não foi possível baixar. Confira a sua conexão e tente de novo.";

/** "Não encontrado", sozinho, não diria a quem acabou de clicar o que não foi encontrado. */
const MENSAGENS: Partial<Record<CodigoDeErro, string>> = {
  NAO_ENCONTRADO: "Este arquivo não existe ou você não tem mais acesso a ele.",
  NAO_AUTENTICADO: "A sua sessão terminou. Entre de novo para baixar.",
};

/** O servidor manda o arquivo como anexo, e o navegador o baixa sem sair da página. */
function receber(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.rel = "noreferrer";
  link.click();
}

function useBaixar(projetoId: string) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const emCurso = useRef(false);

  const baixar = (arquivoId: string) => ({ detail: cliquesSeguidos }: MouseEvent) => {
    // Cada chamada grava um download. O estado só muda no próximo desenho, tarde demais para um clique duplo.
    if (emCurso.current || cliquesSeguidos > 1) return;
    emCurso.current = true;
    setErro(null);
    iniciar(async () => {
      const resultado = await baixarArquivo({ projetoId, arquivoId }).catch(() => null);
      emCurso.current = false;
      if (resultado?.ok) return receber(resultado.dados.url);
      iniciar(() => setErro(resultado ? (MENSAGENS[resultado.erro.codigo] ?? resultado.erro.mensagem) : SEM_RESPOSTA));
    });
  };

  return { baixar, pendente, erro };
}

const Falha = ({ erro }: { erro: string | null }) =>
  erro && (
    <p role="alert" className="col-span-full rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg">
      {erro}
    </p>
  );

export function Baixar({
  projetoId,
  arquivos,
  unificado = false,
  compacto = false,
}: {
  projetoId: string;
  arquivos: readonly ArquivoParaBaixar[];
  /** Um só botão com menu quando houver mais de um formato (barra compacta da página do documento). */
  unificado?: boolean;
  compacto?: boolean;
}) {
  const { baixar, pendente, erro } = useBaixar(projetoId);
  const estiloBotao = cn("data-disabled:opacity-50 max-md:h-11", compacto && "md:h-9 md:px-3");

  if (unificado && arquivos.length > 0) {
    const [primeiro, ...outros] = arquivos;
    return (
      <div className="grid gap-2">
        {outros.length === 0 ? (
          <Button variant="outline" disabled={pendente} focusableWhenDisabled onClick={baixar(primeiro.id)} className={estiloBotao}>
            <Download aria-hidden />
            {`Baixar ${primeiro.formato}`}
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" disabled={pendente} focusableWhenDisabled className={estiloBotao} />}
            >
              <Download aria-hidden />
              Baixar
              <ChevronDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {arquivos.map(({ id, formato }) => (
                <DropdownMenuItem key={id} className="min-h-11 px-3 md:min-h-10" onClick={baixar(id)}>
                  {`Baixar ${formato}`}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Falha erro={erro} />
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {arquivos.map(({ id, formato }) => (
          <Button
            key={id}
            variant="outline"
            disabled={pendente}
            focusableWhenDisabled
            onClick={baixar(id)}
            className={estiloBotao}
          >
            <Download aria-hidden />
            {`Baixar ${formato}`}
          </Button>
        ))}
      </div>
      <Falha erro={erro} />
    </div>
  );
}

/** Um só botão, só com o ícone. Com mais de um formato, ele pergunta qual. */
export function BaixarDaLinha({ projetoId, arquivos, de, compacto }: { projetoId: string } & PedidoDeDownload) {
  const { baixar, pendente, erro } = useBaixar(projetoId);
  const comum = {
    variant: "ghost",
    size: compacto ? "icon-sm" : "icon",
    title: "Baixar",
    disabled: pendente,
    focusableWhenDisabled: true,
    className: "text-primary data-disabled:opacity-50 max-md:size-11",
  } as const;
  const [primeiro, ...outros] = arquivos;
  return (
    <>
      {outros.length === 0 ? (
        <Button {...comum} aria-label={`Baixar ${primeiro.formato} da ${de}`} onClick={baixar(primeiro.id)}>
          <Download aria-hidden />
        </Button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button {...comum} aria-label={`Baixar a ${de}`} />}>
            <Download aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            {arquivos.map(({ id, formato }) => (
              <DropdownMenuItem key={id} className="min-h-11 px-3 md:min-h-10" onClick={baixar(id)}>
                {`Baixar ${formato}`}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Falha erro={erro} />
    </>
  );
}
