"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { ACIONA_A_LINHA, DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel, RodapeDoPainel } from "@/components/domain/InspectorPanel";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import type { AcaoDaDisciplina, AllowedActions, EstadoDaAcao } from "@/core/domain/policies";
import { alterarDisciplina, excluirDisciplina } from "../actions";
import { AvisoDaTrocaDeEquipe } from "../aviso";
import { PainelDeCadastro, type OpcoesDoCadastro } from "./cadastro";
import { CampoDeEquipe } from "./campo-de-equipe";

interface DisciplinaNaTela {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipe: { readonly id: string; readonly nome: string } | null;
  /** Preenchido: o código não muda, por este motivo. */
  readonly travaDoCodigo: string | null;
  readonly acoes: AllowedActions<AcaoDaDisciplina>;
}

const NOVAS = "novas";

export function Disciplinas({
  projetoId,
  cadastrar,
  disciplinas,
  equipes,
  sugestoes,
  limite,
}: OpcoesDoCadastro & {
  cadastrar: EstadoDaAcao;
  disciplinas: readonly DisciplinaNaTela[];
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const escolhida = disciplinas.find(({ id }) => id === aberta);
  // Se outra linha foi aberta enquanto a action respondia, ela continua.
  const fechar = () => setAberta((atual) => (atual === aberta ? null : atual));

  const colunas: readonly Coluna<DisciplinaNaTela>[] = [
    {
      titulo: "Disciplina",
      ordenarPor: ({ nome }) => nome,
      celula: ({ id, nome }) => (
        <button type="button" onClick={() => setAberta(id)} className={ACIONA_A_LINHA}>
          {nome}
        </button>
      ),
    },
    {
      titulo: "Código",
      ordenarPor: ({ codigo }) => codigo,
      celula: ({ codigo }) => <span className="font-mono text-xs">{codigo}</span>,
    },
    {
      titulo: "Equipe",
      ordenarPor: ({ equipe }) => equipe?.nome ?? "",
      celula: ({ equipe }) =>
        equipe?.nome ?? (
          <span className="inline-flex items-center gap-1 rounded-sm bg-status-wip-bg px-1.5 py-0.5 text-xs text-status-wip-fg">
            <TriangleAlert aria-hidden className="size-3 shrink-0" />
            Sem equipe: ninguém pode enviar
          </span>
        ),
    },
  ];

  return (
    <ListaComPainel
      acoes={
        <ActionBar
          acoes={[
            {
              rotulo: "Cadastrar disciplinas",
              estado: cadastrar,
              tipo: "PRINCIPAL",
              aoAcionar: () => setAberta(NOVAS),
            },
          ]}
        />
      }
      painel={
        <>
          {aberta === NOVAS && (
            <PainelDeCadastro
              projetoId={projetoId}
              equipes={equipes}
              limite={limite}
              sugestoes={sugestoes.filter((sugestao) => !disciplinas.some(({ codigo }) => codigo === sugestao.codigo))}
              aoFechar={fechar}
            />
          )}
          {escolhida && (
            <PainelDaDisciplina
              key={escolhida.id}
              projetoId={projetoId}
              disciplina={escolhida}
              equipes={equipes}
              aoFechar={fechar}
            />
          )}
        </>
      }
    >
      <DataTable
        rotulo="Disciplinas do projeto"
        colunas={colunas}
        itens={disciplinas}
        chave={({ id }) => id}
        selecionado={aberta}
        vazio={
          <EstadoVazio titulo="Ainda não há disciplinas">
            Cadastre as do projeto em “Cadastrar disciplinas”. Equipes, nomes de arquivo e pastas usam esta lista.
          </EstadoVazio>
        }
      />
    </ListaComPainel>
  );
}

function PainelDaDisciplina({
  projetoId,
  disciplina: { id: disciplinaId, codigo, nome, equipe, travaDoCodigo, acoes },
  equipes,
  aoFechar,
}: Pick<OpcoesDoCadastro, "projetoId" | "equipes"> & { disciplina: DisciplinaNaTela; aoFechar: () => void }) {
  const router = useRouter();
  const [excluindo, setExcluindo] = useState(false);
  // O painel fica com o que mostrava ao abrir: se acompanhasse as props, salvar desfaria sem aviso a mudança de outra pessoa.
  const [{ origem, codigoTravado, equipeTravada }] = useState(() => ({
    origem: { codigo, nome, equipeId: equipe?.id ?? null },
    codigoTravado: travaDoCodigo,
    equipeTravada: acoes.trocarEquipe.motivoDoBloqueio,
  }));
  const [equipeId, setEquipeId] = useState(origem.equipeId ?? "");
  const concluir = (aviso: string) => {
    toast.success(aviso);
    router.refresh();
    aoFechar();
  };

  return (
    <InspectorPanel titulo={nome} aoFechar={aoFechar}>
      {acoes.alterar.permitida && (
        <Formulario
          rotulo="Salvar"
          enviar={async (valores) => {
            const resultado = await alterarDisciplina({
              projetoId,
              disciplinaId,
              codigo: valores.codigo,
              nome: valores.nome,
              // Do estado, porque um campo desabilitado não vem em `valores`, e a ausência dele tiraria a equipe.
              equipeId,
              origem,
            });
            // Para que a lista e o painel reaberto mostrem o que a outra pessoa salvou.
            if (!resultado.ok && resultado.erro.codigo === "CONFLITO") router.refresh();
            return resultado;
          }}
          aoConcluir={() => concluir("Disciplina salva")}
        >
          <Campo
            nome="codigo"
            rotulo="Código"
            ajuda={codigoTravado ?? "De 2 a 6 letras maiúsculas ou números. É o que aparece no nome dos arquivos."}
            readOnly={codigoTravado !== null}
            autoComplete="off"
            maxLength={6}
            defaultValue={origem.codigo}
            required
          />
          <Campo nome="nome" rotulo="Nome" autoComplete="off" defaultValue={origem.nome} required />
          <div>
            <CampoDeEquipe
              nome="equipeId"
              rotulo="Equipe"
              ajuda={equipeTravada ?? "Só os projetistas da equipe enviam documentos da disciplina."}
              disabled={equipeTravada !== null}
              equipes={equipes}
              equipeId={equipeId}
              aoMudar={setEquipeId}
            />
            <AvisoDaTrocaDeEquipe mudou={equipeId !== (origem.equipeId ?? "")} />
          </div>
        </Formulario>
      )}
      <RodapeDoPainel>
        <ActionBar
          acoes={[
            {
              rotulo: "Excluir disciplina",
              estado: acoes.excluir,
              tipo: "DESTRUTIVA",
              aoAcionar: () => setExcluindo(true),
            },
          ]}
        />
        {excluindo && (
          <Confirmacao
            titulo={`Excluir a disciplina ${nome}?`}
            rotulo="Excluir"
            destrutiva
            confirmar={() => excluirDisciplina({ projetoId, disciplinaId })}
            aoConcluir={() => concluir("Disciplina excluída")}
            aoDesistir={() => setExcluindo(false)}
          >
            Ela sai também das pastas, e nomes com o código {codigo} deixam de ser aceitos.
          </Confirmacao>
        )}
      </RodapeDoPainel>
    </InspectorPanel>
  );
}
