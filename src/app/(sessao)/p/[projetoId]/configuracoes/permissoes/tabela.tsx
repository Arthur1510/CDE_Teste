"use client";

import { DataTable } from "@/components/domain/DataTable";

/** Seção 3 do PRD, na ordem de `OPCOES_DE_PAPEL`: coordenador, projetista, obra e leitor. */
const PERMISSOES: readonly (readonly [string, readonly [string, string, string, string]])[] = [
  ["Ver WIP", ["De todas as equipes", "Só da própria equipe", "Não", "Não"]],
  ["Ver compartilhados", ["Sim", "Sim", "Não", "Não"]],
  ["Ver publicados", ["Sim", "Sim", "Só os vigentes, nas fases que a obra recebe", "Só os vigentes"]],
  ["Ver painel e auditoria", ["Sim", "Não", "Não", "Não"]],
  ["Enviar e submeter", ["Não", "Da própria equipe", "Não", "Não"]],
  ["Aprovar e devolver", ["Sim", "Não", "Não", "Não"]],
  ["Organizar subpastas", ["Em qualquer disciplina", "Nas próprias disciplinas", "Não", "Não"]],
  ["Apontamentos", ["Criar e encerrar", "Criar e tratar", "Não", "Não"]],
  ["RFIs", ["Encaminhar, responder e encerrar", "Responder", "Abrir e encerrar", "Não"]],
  ["Liberar acesso a uma pasta", ["Sim", "Não", "Não", "Não"]],
  ["Configurar o projeto", ["Sim", "Não", "Não", "Não"]],
];

export function TabelaDePermissoes({ papeis }: { papeis: readonly string[] }) {
  return (
    <DataTable
      rotulo="Permissões de cada papel"
      colunas={[
        { titulo: "Permissão", celula: ([nome]) => <span className="font-semibold">{nome}</span> },
        ...papeis.map((titulo, indice) => ({
          titulo,
          celula: ([, valores]: (typeof PERMISSOES)[number]) => (
            <span className={valores[indice] === "Não" ? "text-muted-foreground" : undefined}>{valores[indice]}</span>
          ),
        })),
      ]}
      itens={PERMISSOES}
      chave={([nome]) => nome}
      vazio={null}
    />
  );
}
