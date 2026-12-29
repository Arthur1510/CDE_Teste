"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TituloDoCartao } from "@/components/domain/Cartao";
import { Formulario } from "@/components/domain/Formulario";
import { exemploDeNome, type DefinicaoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { definirPadrao } from "../actions";
import { DuasColunas } from "../duas-colunas";
import { localizarErro } from "../linhas";
import { CamposDoPadrao } from "./campos-do-padrao";
import { definicaoDoRascunho, rascunhar } from "./rascunho";
import { TesteDeNome } from "./teste-de-nome";

export function Nomenclatura({
  projetoId,
  definir,
  versao,
  definicao,
  codigosDoExemplo,
}: {
  projetoId: string;
  definir: EstadoDaAcao;
  versao: number;
  definicao: DefinicaoDoPadrao;
  codigosDoExemplo: { obra: string; disciplina: string };
}) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState(() => rascunhar(definicao));
  const [versaoNaTela, setVersaoNaTela] = useState(versao);
  // Uma versão nova traz o seu conteúdo: salvar o rascunho antigo com o número dela apagaria a mudança de outra pessoa.
  if (versao !== versaoNaTela) {
    setVersaoNaTela(versao);
    setRascunho(rascunhar(definicao));
  }
  const naTela = definicaoDoRascunho(rascunho);

  return (
    <DuasColunas
      rotuloDaLateral="Exemplo e teste"
      lateral={
        <>
          <section className="grid gap-1.5">
            <TituloDoCartao id="exemplo">Exemplo</TituloDoCartao>
            <output aria-labelledby="exemplo" className="rounded-lg bg-selected px-3.5 py-3 font-mono text-primary-strong wrap-anywhere">
              {exemploDeNome(naTela, codigosDoExemplo)}
            </output>
            <p className="text-xs text-muted-foreground">Versão {versao} do padrão.</p>
          </section>
          <TesteDeNome projetoId={projetoId} definicao={naTela} />
        </>
      }
    >
      {definir.permitida && (
        <Formulario
          rotulo="Salvar padrão"
          acaoSempreVisivel
          enviar={async () =>
            localizarErro(await definirPadrao({ projetoId, versaoBase: versao, definicao: naTela }), {
              campos: rascunho.campos,
              tipos: rascunho.tipos,
            })
          }
          aoConcluir={() => {
            toast.success("Padrão salvo");
            router.refresh();
          }}
        >
          <CamposDoPadrao rascunho={rascunho} aoMudar={(mudanca) => setRascunho((atual) => ({ ...atual, ...mudanca }))} />
        </Formulario>
      )}
    </DuasColunas>
  );
}
