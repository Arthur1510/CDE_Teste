# Contrato de Aceitação — [FXX: Nome da Feature]

> **Espelho objetivo de validação.** Todo critério abaixo precisa ter cobertura automatizada correspondente e ser verificado pelo subagente Avaliador (contexto isolado) antes do merge.

## 1. Domínio / Core (Testes Unitários)
- [ ] **C01** `[unit]`: Dado [estado inicial], quando [ação], então [resultado determinístico esperado].
- [ ] **C02** `[unit]`: Dado [condição de invariante], quando [tentativa inválida], então deve lançar `[DomainError]`.

## 2. API / Server Actions e Persistência (Testes de Integração)
- [ ] **C03** `[integration]`: Chamada válida com usuário autorizado persiste os dados, registra `AuditEntry` e retorna status `200`/`201` com payload conforme schema.
- [ ] **C04** `[integration]`: Operação atômica (se houver) garante consistência em caso de falha parcial.

## 3. Segurança e Casos Negativos (Obrigatório)
- [ ] **C05** `[integration]`: Usuário não autenticado recebe `401 Unauthorized`.
- [ ] **C06** `[integration]`: Usuário autenticado sem permissão no `projectId` (ou papel insuficiente, ex.: `VIEWER`) recebe `403 Forbidden` e nenhum dado é alterado.
- [ ] **C07** `[integration]`: Payload inválido ou arquivo acima do limite configurado (`50 MB`) é rejeitado antes de gerar ticket/persistir.

## 4. Fluxos de Usuário / UI (Playwright E2E)
- [ ] **C08** `[e2e]`: Acessando `/projects/[id]/...` como `[Papel A]`, ao executar `[fluxo feliz]`, a interface atualiza com feedback visual, reflete o novo estado após recarregar a página e preserva o estado na URL.
- [ ] **C09** `[e2e]`: Acessando a mesma tela como `[Papel B / restrito]`, botões não permitidos não aparecem e itens restritos (ex.: `WIP`/`SHARED` para `VIEWER`) não são renderizados.

## 5. Critérios Não-Funcionais
- [ ] **C10** `[static]`: `npm run typecheck`, `npm run lint` (incluindo sensor de Clean Architecture) e `npm run build` passam com zero erros.
