"use client";

import { Download } from "lucide-react";
import { useRef, useState, useTransition, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import type { CodigoDeErro } from "@/core/domain/erros";
import { baixarArquivo } from "./actions";
import type { ArquivoNoInspetor } from "./tela";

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

export function Baixar({
  projetoId,
  arquivos,
  revisao,
}: {
  projetoId: string;
  arquivos: readonly Pick<ArquivoNoInspetor, "id" | "formato">[];
  /** Como `R02`, onde há arquivos de mais de uma. */
  revisao?: string;
}) {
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

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {arquivos.map(({ id, formato }) => (
          <Button
            key={id}
            variant="outline"
            disabled={pendente}
            focusableWhenDisabled
            aria-label={revisao && `Baixar ${formato} da ${revisao}`}
            onClick={baixar(id)}
            className="data-disabled:opacity-50 max-md:h-11"
          >
            <Download aria-hidden />
            {revisao ? formato : `Baixar ${formato}`}
          </Button>
        ))}
      </div>
      {erro && (
        <p role="alert" className="rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg">
          {erro}
        </p>
      )}
    </div>
  );
}
