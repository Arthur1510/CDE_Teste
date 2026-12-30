"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState } from "react";
import { toast } from "sonner";
import { TituloDoCartao } from "@/components/domain/Cartao";
import { Formulario } from "@/components/domain/Formulario";
import {
  exemploDeNome,
  exemploPorCampo,
  type DefinicaoDoPadrao,
  type TravasDoPadrao,
} from "@/core/domain/padrao-nomenclatura";
import type { ResultadoDaAction } from "@/core/domain/erros";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { definirPadrao } from "../actions";
import { DuasColunas } from "../duas-colunas";
import { localizarErro } from "../linhas";
import { AjustesDoCampo } from "./ajustes-do-campo";
import { CamposDoNome, Separador } from "./campos-do-nome";
import { conciliarComSalva, definicaoDoRascunho, campoDoControle, rascunhar, type Rascunho } from "./rascunho";
import { TesteDeNome } from "./teste-de-nome";

export function Nomenclatura({
  projetoId,
  definir,
  versao,
  definicao,
  travas,
  codigosDoExemplo,
}: {
  projetoId: string;
  definir: EstadoDaAcao;
  versao: number;
  definicao: DefinicaoDoPadrao;
  travas: TravasDoPadrao;
  codigosDoExemplo: { obra: string; disciplina: string };
}) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState(() => rascunhar(definicao));
  const [salvo, setSalvo] = useState(rascunho);
  const [escolhido, setEscolhido] = useState<number>();
  const [comErro, setComErro] = useState<number>();
  const [versaoNaTela, setVersaoNaTela] = useState(versao);
  const [salvando, marcarSalvando] = useOptimistic(false);
  // Uma versão mais nova que a da tela é de outra pessoa e traz o seu conteúdo: salvar o rascunho antigo com o número
  // dela apagaria a mudança. Durante o salvamento, ainda não se sabe se ela é a que está sendo salva.
  if (!salvando && versao > versaoNaTela) {
    setVersaoNaTela(versao);
    const recebido = rascunhar(definicao);
    setRascunho(recebido);
    setSalvo(recebido);
    // As chaves recomeçam: as antigas apontariam para outros campos.
    setEscolhido(undefined);
    setComErro(undefined);
  }
  const situacao = { travas, salvo, rascunho };
  const naTela = definicaoDoRascunho(rascunho);
  const pendente = JSON.stringify(naTela) !== JSON.stringify(definicaoDoRascunho(salvo));
  const exemplos = exemploPorCampo(naTela, codigosDoExemplo);
  // Na abertura, a fase: é o primeiro campo que tem o que ajustar e nunca sai do nome.
  const aberto =
    rascunho.campos.find(({ chave }) => chave === escolhido) ?? rascunho.campos.find(({ tipo }) => tipo === "FASE")!;
  const mudar = (mudanca: (atual: Rascunho) => Partial<Rascunho>) => {
    setRascunho((atual) => ({ ...atual, ...mudanca(atual) }));
    if (aberto.chave === comErro) setComErro(undefined);
  };
  /** Abre e marca o campo que o servidor recusou, porque só um fica à vista. */
  const mostrarErro = <T,>(resultado: ResultadoDaAction<T>) => {
    const localizado = localizarErro(resultado, { campos: rascunho.campos, tipos: rascunho.tipos });
    const chave = localizado.ok ? undefined : campoDoControle(localizado.erro.campo, rascunho.campos);
    setComErro(chave);
    if (chave !== undefined) setEscolhido(chave);
    return localizado;
  };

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
            <p className="text-xs text-muted-foreground">
              {pendente && <span className="font-semibold text-foreground">Mudanças ainda não salvas. Em uso: </span>}
              {pendente ? "versão" : "Versão"} {versaoNaTela} do padrão.
            </p>
          </section>
          <TesteDeNome projetoId={projetoId} definicao={naTela} aoRecusarPadrao={mostrarErro} />
        </>
      }
    >
      {definir.permitida && (
        <Formulario
          rotulo="Salvar padrão"
          acaoSempreVisivel
          enviar={async () => {
            marcarSalvando(true);
            const resultado = await definirPadrao({ projetoId, versaoBase: versaoNaTela, definicao: naTela });
            // Um conflito em um campo é uma trava, de um documento que chegou depois: a tela passa a mostrá-la.
            if (!resultado.ok && resultado.erro.codigo === "CONFLITO" && resultado.erro.campo) router.refresh();
            return mostrarErro(resultado);
          }}
          aoConcluir={({ versao: nova, definicao: salva }) => {
            setVersaoNaTela(nova);
            // `rascunho` é o que foi enviado; `atual`, o que está na tela agora.
            const conciliar = (atual: Rascunho) => conciliarComSalva(atual, { enviados: rascunho.campos, salva });
            setRascunho(conciliar);
            setSalvo(conciliar(rascunho));
            toast.success("Padrão salvo");
            router.refresh();
          }}
        >
          <CamposDoNome
            situacao={situacao}
            exemplos={exemplos}
            aberto={aberto.chave}
            comErro={comErro}
            aoAbrir={setEscolhido}
            aoMudar={mudar}
          />
          <AjustesDoCampo
            situacao={situacao}
            aberto={aberto}
            exemplo={exemplos[rascunho.campos.indexOf(aberto)]}
            aoAbrir={setEscolhido}
            aoMudar={mudar}
          />
          <Separador separador={rascunho.separador} aoMudar={mudar} />
        </Formulario>
      )}
    </DuasColunas>
  );
}
