"use client";

import { cn } from "cn";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { CamposDeFuncao, type OpcoesDeFuncao } from "@/components/domain/CamposDeFuncao";
import { Confirmacao } from "@/components/domain/Confirmacao";
import { ConvitePanel } from "@/components/domain/ConvitePanel";
import { ACIONA_A_LINHA, DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { CampoDeSelecao, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel, RodapeDoPainel } from "@/components/domain/InspectorPanel";
import { ResultadoDoConvite, type ConviteEntregue } from "@/components/domain/LinkDoConvite";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import type { AcaoDoConvite, AcaoDoMembro, AllowedActions, EstadoDaAcao } from "@/core/domain/policies";
import { alterarMembro, cancelarConvite, convidarMembro, removerMembro, renovarConvite } from "../actions";

interface Linha {
  readonly id: string;
  readonly titulo: string;
  readonly papel: string;
  readonly equipe: string | null;
}

interface MembroNaTela extends Linha {
  readonly tipo: "MEMBRO";
  readonly email: string;
  readonly funcao: { readonly papel: string; readonly equipeId: string | null };
  readonly ehVoce: boolean;
  readonly acoes: AllowedActions<AcaoDoMembro>;
}

interface ConviteNaTela extends Linha {
  readonly tipo: "CONVITE";
  readonly vencido: boolean;
  readonly validoAte: string;
  readonly acoes: AllowedActions<AcaoDoConvite>;
}

const NOVO = "novo";

const Situacao = ({ vencido }: { vencido: boolean }) => (
  <span
    className={cn(
      "inline-block rounded-sm px-1.5 text-xs leading-5 whitespace-nowrap",
      vencido
        ? "bg-validation-error-bg text-validation-error-fg"
        : "bg-status-wip-bg text-status-wip-fg",
    )}
  >
    {vencido ? "Convite vencido" : "Convite pendente"}
  </span>
);

export function Membros({
  projetoId,
  convidar,
  membros,
  convites,
  ...opcoes
}: OpcoesDeFuncao & {
  projetoId: string;
  convidar: EstadoDaAcao;
  membros: readonly MembroNaTela[];
  convites: readonly ConviteNaTela[];
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState<string | null>(null);
  // Se outra linha foi aberta enquanto a action respondia, ela continua.
  const fechar = () => setAberto((atual) => (atual === aberto ? null : atual));
  const membro = membros.find(({ id }) => id === aberto);
  const convite = convites.find(({ id }) => id === aberto);

  const colunas: readonly Coluna<MembroNaTela | ConviteNaTela>[] = [
    {
      titulo: "Pessoa",
      ordenarPor: ({ titulo }) => titulo,
      celula: (linha) => (
        <span className={cn("flex", linha.tipo === "MEMBRO" ? "flex-col items-start" : "flex-wrap items-center gap-x-2")}>
          <button type="button" onClick={() => setAberto(linha.id)} className={ACIONA_A_LINHA}>
            {linha.titulo}
          </button>
          {linha.tipo === "MEMBRO" ? (
            <span className="text-xs text-muted-foreground wrap-anywhere">{linha.email}</span>
          ) : (
            <Situacao vencido={linha.vencido} />
          )}
        </span>
      ),
    },
    { titulo: "Papel", ordenarPor: ({ papel }) => papel, celula: ({ papel }) => papel },
    { titulo: "Equipe", ordenarPor: ({ equipe }) => equipe ?? "", celula: ({ equipe }) => equipe ?? "—" },
  ];

  return (
    <ListaComPainel
      acoes={
        <ActionBar
          acoes={[{ rotulo: "Convidar", estado: convidar, tipo: "PRINCIPAL", aoAcionar: () => setAberto(NOVO) }]}
        />
      }
      painel={
        <>
          {aberto === NOVO && (
            <ConvitePanel
              {...opcoes}
              convidar={(dados) => convidarMembro({ projetoId, ...dados })}
              aoConvidar={() => router.refresh()}
              aoFechar={fechar}
            />
          )}
          {membro && (
            <PainelDoMembro key={membro.id} projetoId={projetoId} membro={membro} {...opcoes} aoFechar={fechar} />
          )}
          {convite && <PainelDoConvite key={convite.id} projetoId={projetoId} convite={convite} aoFechar={fechar} />}
        </>
      }
    >
      <DataTable
        rotulo="Membros e convites"
        colunas={colunas}
        itens={[...membros, ...convites]}
        chave={({ id }) => id}
        selecionado={aberto}
        vazio={
          <EstadoVazio titulo="Ainda não há membros">
            Convide o primeiro coordenador em “Convidar”.
          </EstadoVazio>
        }
      />
    </ListaComPainel>
  );
}

function PainelDoMembro({
  projetoId,
  membro: { id: membroId, titulo: nome, email, papel, funcao, ehVoce, acoes },
  papeis,
  equipes,
  aoFechar,
}: OpcoesDeFuncao & { projetoId: string; membro: MembroNaTela; aoFechar: () => void }) {
  const router = useRouter();
  const [removendo, setRemovendo] = useState(false);
  const bloqueio = acoes.alterarPapel.motivoDoBloqueio;

  /** Quem muda o próprio vínculo pode perder esta tela: vai para uma que continua sendo sua. */
  function concluir(aviso: string, destinoDeQuemMudouASi: string) {
    toast.success(aviso);
    if (ehVoce) return router.replace(destinoDeQuemMudouASi);
    router.refresh();
    aoFechar();
  }

  return (
    <InspectorPanel titulo={nome} aoFechar={aoFechar}>
      <p className="text-muted-foreground wrap-anywhere">{email}</p>
      {acoes.alterarPapel.permitida &&
        (bloqueio ? (
          <CampoDeSelecao nome="papel" rotulo="Papel" ajuda={bloqueio} disabled>
            <option>{papel}</option>
          </CampoDeSelecao>
        ) : (
          <Formulario
            rotulo="Salvar"
            enviar={({ papel: escolhido, equipeId }) =>
              alterarMembro({ projetoId, membroId, papel: escolhido, equipeId })
            }
            aoConcluir={() => concluir("Membro alterado", `/p/${projetoId}/documentos`)}
          >
            <CamposDeFuncao papeis={papeis} equipes={equipes} inicial={funcao} />
          </Formulario>
        ))}
      <RodapeDoPainel>
        <ActionBar
          acoes={[
            {
              rotulo: ehVoce ? "Sair do projeto" : "Remover do projeto",
              estado: acoes.remover,
              tipo: "DESTRUTIVA",
              aoAcionar: () => setRemovendo(true),
            },
          ]}
        />
        {removendo && (
          <Confirmacao
            titulo={ehVoce ? "Sair deste projeto?" : `Remover ${nome}?`}
            rotulo={ehVoce ? "Sair" : "Remover"}
            destrutiva
            confirmar={() => removerMembro({ projetoId, membroId })}
            aoConcluir={() => concluir(ehVoce ? "Você saiu do projeto" : "Membro removido", "/projetos")}
            aoDesistir={() => setRemovendo(false)}
          >
            O acesso ao projeto termina na hora. Para voltar, será preciso um novo convite.
          </Confirmacao>
        )}
      </RodapeDoPainel>
    </InspectorPanel>
  );
}

function PainelDoConvite({
  projetoId,
  convite: { id: conviteId, titulo: email, papel, equipe, vencido, validoAte, acoes },
  aoFechar,
}: {
  projetoId: string;
  convite: ConviteNaTela;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState<"RENOVAR" | "CANCELAR" | null>(null);
  const [entregue, setEntregue] = useState<ConviteEntregue | null>(null);
  const desistir = () => setConfirmando(null);

  return (
    <InspectorPanel titulo={email} aoFechar={aoFechar}>
      <div className="grid gap-1">
        <p>{[papel, equipe].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-muted-foreground">
          <Situacao vencido={vencido} /> {vencido ? "Venceu em" : "Vale até"} {validoAte}
        </p>
      </div>
      {entregue && <ResultadoDoConvite {...entregue} />}
      <ActionBar
        acoes={[
          { rotulo: "Gerar novo link", estado: acoes.renovar, aoAcionar: () => setConfirmando("RENOVAR") },
          {
            rotulo: "Cancelar convite",
            estado: acoes.cancelar,
            tipo: "DESTRUTIVA",
            aoAcionar: () => setConfirmando("CANCELAR"),
          },
        ]}
      />
      {confirmando === "RENOVAR" && (
        <Confirmacao
          key="renovar"
          titulo="Gerar um novo link?"
          rotulo="Gerar link"
          confirmar={() => renovarConvite({ projetoId, conviteId })}
          aoConcluir={(novo) => {
            setEntregue(novo);
            desistir();
            router.refresh();
          }}
          aoDesistir={desistir}
        >
          O link anterior deixa de valer. Quem já o recebeu vai precisar do novo.
        </Confirmacao>
      )}
      {confirmando === "CANCELAR" && (
        <Confirmacao
          key="cancelar"
          titulo="Cancelar este convite?"
          rotulo="Cancelar convite"
          destrutiva
          confirmar={() => cancelarConvite({ projetoId, conviteId })}
          aoConcluir={() => {
            toast.success("Convite cancelado");
            router.refresh();
            aoFechar();
          }}
          aoDesistir={desistir}
        >
          O link deixa de valer. Se mudar de ideia, faça outro convite.
        </Confirmacao>
      )}
    </InspectorPanel>
  );
}
