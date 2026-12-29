"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { ACIONA_A_LINHA, DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { Campo, Formulario, GrupoDeCampos } from "@/components/domain/Formulario";
import { InspectorPanel, RodapeDoPainel } from "@/components/domain/InspectorPanel";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import type { AcaoDaEquipe, AllowedActions, EstadoDaAcao } from "@/core/domain/policies";
import { LinkDeTexto } from "../../../../../(conta)/partes";
import { alterarEquipe, criarEquipe, excluirEquipe } from "../actions";

interface DisciplinaNaTela {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipe: { readonly id: string; readonly nome: string } | null;
}

interface EquipeNaTela {
  readonly id: string;
  readonly nome: string;
  readonly membros: readonly string[];
  readonly convitesPendentes: number;
  readonly acoes: AllowedActions<AcaoDaEquipe>;
}

const NOVA = "nova";

export function Equipes({
  projetoId,
  criar,
  cadastroDeDisciplinas,
  disciplinas,
  equipes,
}: {
  projetoId: string;
  criar: EstadoDaAcao;
  /** Ausente para quem não tem a aba Disciplinas. */
  cadastroDeDisciplinas?: string;
  disciplinas: readonly DisciplinaNaTela[];
  equipes: readonly EquipeNaTela[];
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const escolhida = equipes.find(({ id }) => id === aberta);
  // Se outra linha foi aberta enquanto a action respondia, ela continua.
  const fechar = () => setAberta((atual) => (atual === aberta ? null : atual));

  const colunas: readonly Coluna<EquipeNaTela>[] = [
    {
      titulo: "Equipe",
      ordenarPor: ({ nome }) => nome,
      celula: ({ id, nome }) => (
        <button type="button" onClick={() => setAberta(id)} className={ACIONA_A_LINHA}>
          {nome}
        </button>
      ),
    },
    {
      titulo: "Disciplinas",
      celula: ({ id }) => (
        <span className="font-mono text-xs">
          {disciplinas
            .filter(({ equipe }) => equipe?.id === id)
            .map(({ codigo }) => codigo)
            .join(", ")}
        </span>
      ),
    },
    {
      titulo: "Membros",
      celula: ({ membros, convitesPendentes }) => {
        const convites = convitesPendentes === 1 ? "1 convite pendente" : `${convitesPendentes} convites pendentes`;
        return (
          <>
            {membros.join(", ") || <span className="text-muted-foreground">Ninguém ainda</span>}
            {convitesPendentes > 0 && <span className="text-xs text-muted-foreground"> · {convites}</span>}
          </>
        );
      },
    },
  ];

  return (
    <ListaComPainel
      acoes={
        <>
          {cadastroDeDisciplinas && (
            <LinkDeTexto href={cadastroDeDisciplinas}>Falta uma disciplina? Cadastre em Disciplinas</LinkDeTexto>
          )}
          <ActionBar
            acoes={[{ rotulo: "Nova equipe", estado: criar, tipo: "PRINCIPAL", aoAcionar: () => setAberta(NOVA) }]}
          />
        </>
      }
      painel={
        (escolhida || aberta === NOVA) && (
          <PainelDaEquipe
            key={aberta}
            projetoId={projetoId}
            equipe={escolhida}
            disciplinas={disciplinas}
            aoFechar={fechar}
          />
        )
      }
    >
      <DataTable
        rotulo="Equipes do projeto"
        colunas={colunas}
        itens={equipes}
        chave={({ id }) => id}
        selecionado={aberta}
        vazio={
          <EstadoVazio titulo="Ainda não há equipes">
            Crie a primeira em “Nova equipe”. As disciplinas dela definem o que os seus projetistas podem enviar.
          </EstadoVazio>
        }
      />
    </ListaComPainel>
  );
}

function PainelDaEquipe({
  projetoId,
  equipe,
  disciplinas,
  aoFechar,
}: {
  projetoId: string;
  /** Ausente ao criar. */
  equipe?: EquipeNaTela;
  disciplinas: readonly DisciplinaNaTela[];
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [excluindo, setExcluindo] = useState(false);
  const [escolhidas, setEscolhidas] = useState<readonly string[]>(() =>
    equipe ? disciplinas.filter((d) => d.equipe?.id === equipe.id).map(({ id }) => id) : [],
  );
  const concluir = (aviso: string) => {
    toast.success(aviso);
    router.refresh();
    aoFechar();
  };

  return (
    <InspectorPanel titulo={equipe?.nome ?? "Nova equipe"} aoFechar={aoFechar}>
      {(!equipe || equipe.acoes.alterar.permitida) && (
        <Formulario
          rotulo={equipe ? "Salvar" : "Criar equipe"}
          enviar={({ nome }) => {
            const dados = { projetoId, nome, disciplinas: [...escolhidas] };
            return equipe ? alterarEquipe({ ...dados, equipeId: equipe.id }) : criarEquipe(dados);
          }}
          aoConcluir={() => concluir(equipe ? "Equipe salva" : "Equipe criada")}
        >
          <Campo nome="nome" rotulo="Nome" autoComplete="off" defaultValue={equipe?.nome} required />
          <GrupoDeCampos nome="disciplinas" rotulo="Disciplinas" ajuda="Cada disciplina pertence a uma só equipe.">
            {disciplinas.map(({ id, codigo, nome, equipe: dona }) => {
              const deOutra = dona !== null && dona.id !== equipe?.id;
              return (
                <label key={id} className="flex min-h-11 items-center gap-2 md:min-h-8">
                  <input
                    type="checkbox"
                    disabled={deOutra}
                    checked={escolhidas.includes(id)}
                    onChange={({ target }) =>
                      setEscolhidas((atuais) => (target.checked ? [...atuais, id] : atuais.filter((d) => d !== id)))
                    }
                    className="size-4.5 shrink-0 accent-primary"
                  />
                  <span className="font-mono text-xs">{codigo}</span>
                  <span>
                    {nome}
                    {deOutra && <span className="text-xs text-muted-foreground"> · da equipe {dona.nome}</span>}
                  </span>
                </label>
              );
            })}
          </GrupoDeCampos>
        </Formulario>
      )}
      <RodapeDoPainel>
        {equipe && (
          <ActionBar
            acoes={[
              {
                rotulo: "Excluir equipe",
                estado: equipe.acoes.excluir,
                tipo: "DESTRUTIVA",
                aoAcionar: () => setExcluindo(true),
              },
            ]}
          />
        )}
        {equipe && excluindo && (
          <Confirmacao
            titulo={`Excluir a equipe ${equipe.nome}?`}
            rotulo="Excluir"
            destrutiva
            confirmar={() => excluirEquipe({ projetoId, equipeId: equipe.id })}
            aoConcluir={() => concluir("Equipe excluída")}
            aoDesistir={() => setExcluindo(false)}
          >
            As disciplinas dela ficam livres para outras equipes.
          </Confirmacao>
        )}
      </RodapeDoPainel>
    </InspectorPanel>
  );
}
