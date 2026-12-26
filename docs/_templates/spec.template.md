# Spec — [FXX: Nome da Feature]

- **Feature PRD:** `FXX`
- **Blast Radius:** Baixo (1) | Médio (3) | Alto (5)
- **Revisão Humana Obrigatória:** Sim | Não
- **Dependências:** `F00`, ...

---

## 1. Resumo Técnico
> 1 parágrafo direto explicando o que muda no sistema e qual objetivo de negócio esta entrega fecha.

---

## 2. Arquivos e Camadas Afetadas

| Camada | Arquivo (criar/editar) | Responsabilidade |
| :--- | :--- | :--- |
| `src/core/domain/` | `...` | Entidades / VOs / Políticas puras |
| `src/core/ports/` | `...` | Interfaces / Contratos |
| `src/core/use-cases/` | `...` | Casos de uso |
| `src/infra/` | `...` | Adapters (DB / Storage) + registro no `container.ts` |
| `src/components/` | `...` | Componentes de domínio e UI |
| `src/app/` | `...` | Rotas, Server Components, Server Actions / API Routes |

---

## 3. Fluxo Principal (Diagrama Curto)

```text
[Browser / UI]
   │  (1) Action / Request (Zod validation + Session)
   ▼
[src/app/ Delivery]
   │  (2) Use Case (actorId + input)
   ▼
[src/core/use-cases/] ──▶ [src/core/domain/policies]
   │  (3) Port call
   ▼
[src/infra/ Adapter] ──▶ [Postgres / Storage]
```

---

## 4. Decisões Técnicas e Trade-offs
- **Decisão:** ...
- **Alternativas consideradas:** ...
- **Trade-off aceito:** ...

---

## 5. Riscos e Pontos de Atenção
- [Ex.: Concorrência na numeração de revisão `R00 -> R01` — garantida por constraint única `(document_id, revision_code)` no Postgres].
- [Ex.: Limite de 4,5 MB da Vercel — arquivo não trafega pela Server Action].
