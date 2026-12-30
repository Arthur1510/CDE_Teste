"use client";

import { cn } from "cn";
import { Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";

const trazArquivos = ({ dataTransfer }: { dataTransfer: DataTransfer | null }) =>
  dataTransfer?.types.includes("Files") ?? false;

/** Fora da área, o navegador abriria o arquivo solto no lugar da página, e o que está nela se perderia. */
function useSoltarSoNaArea() {
  useEffect(() => {
    const controle = new AbortController();
    const impedir = (evento: globalThis.DragEvent) => {
      if (evento.defaultPrevented || !trazArquivos(evento)) return;
      evento.preventDefault();
      if (evento.dataTransfer) evento.dataTransfer.dropEffect = "none";
    };
    for (const tipo of ["dragover", "drop"] as const) window.addEventListener(tipo, impedir, { signal: controle.signal });
    return () => controle.abort();
  }, []);
}

/** Área de soltar. O botão faz o mesmo que arrastar, para o teclado e o celular. */
export function FileDropzone({
  ajuda,
  extensoes,
  aoReceber,
}: {
  /** O que pode ser solto aqui. */
  ajuda: string;
  /** Sem o ponto. Só filtra a escolha no computador: o que for solto precisa ser conferido. */
  extensoes: readonly string[];
  aoReceber: (arquivos: readonly File[]) => void;
}) {
  const id = useId();
  const seletor = useRef<HTMLInputElement>(null);
  const [porCima, setPorCima] = useState(false);
  useSoltarSoNaArea();

  const aoPassar = (evento: DragEvent) => {
    if (!trazArquivos(evento)) return;
    evento.preventDefault();
    evento.dataTransfer.dropEffect = "copy";
    setPorCima(true);
  };
  const aoSair = ({ currentTarget, relatedTarget }: DragEvent) => {
    if (!currentTarget.contains(relatedTarget as Node | null)) setPorCima(false);
  };
  const aoSoltar = (evento: DragEvent) => {
    if (!trazArquivos(evento)) return;
    evento.preventDefault();
    setPorCima(false);
    aoReceber([...evento.dataTransfer.files]);
  };

  return (
    <div
      data-slot="file-dropzone"
      onDragEnter={aoPassar}
      onDragOver={aoPassar}
      onDragLeave={aoSair}
      onDrop={aoSoltar}
      className={cn(
        "grid justify-items-center gap-1 rounded-lg border-2 border-dashed border-input px-4 py-5 text-center transition-colors",
        porCima ? "border-primary bg-selected" : "bg-surface",
      )}
    >
      <Upload aria-hidden className="size-6 text-primary" />
      <p>
        Solte arquivos aqui ou{" "}
        <button
          type="button"
          aria-describedby={id}
          onClick={() => seletor.current?.click()}
          className="min-h-11 rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring md:min-h-6"
        >
          escolha no computador
        </button>
      </p>
      <p id={id} className="text-xs text-muted-foreground">
        {ajuda}
      </p>
      <input
        ref={seletor}
        type="file"
        multiple
        hidden
        accept={extensoes.map((extensao) => `.${extensao}`).join(",")}
        onChange={({ currentTarget }) => {
          aoReceber([...(currentTarget.files ?? [])]);
          // Sem isto, escolher de novo o mesmo arquivo não avisaria a página.
          currentTarget.value = "";
        }}
      />
    </div>
  );
}
