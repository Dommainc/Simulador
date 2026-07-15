# Design: Ajustes Simulador — 4 Funcionalidades
**Data:** 2026-05-27 | **Versão:** 3 (pós-revisão técnica)

---

## 1. Ocultar "Nova Simulação" para corretores

### Guard condition
`!isGerente && !isAdmin` (NOT `isCorretor` — pois `isCorretor` é sempre `true` no AuthContext atual).

### AppSidebar.tsx
- Item "Nova Simulação" condicional a `isGerente || isAdmin`

### MeusRegistros.tsx
- Botão "Nova Simulação" no header: oculto para corretores
- Empty state: botão "Criar Primeira Simulação" substituído por "Ir para o Mapa" → `/dashboard/mapa-disponibilidade`
- Botão de visualizar por linha: **mantido** — corretor pode ver simulações existentes
- `handleViewDetails` não muda; a navegação para o wizard com `simulationId` existente **não é bloqueada** pelo guard

### App.tsx — guard de rota `/dashboard/nova-simulacao`
Permite acesso quando **qualquer** das condições abaixo for verdadeira:
1. `isGerente || isAdmin`
2. `location.state?._fromMapa === true` (vindo do mapa de disponibilidade)
3. `location.state?.simulationId != null` (abrindo simulação existente — corretor pode editar/visualizar as próprias)

Caso contrário redireciona para `/dashboard/mapa-disponibilidade`.

---

## 2. Primeiro vencimento = mês atual + 1

```ts
// src/contexts/ProposalContext.tsx
function getFirstDayNextMonth(): string {
  const now = new Date();
  const firstOfNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const y = firstOfNext.getFullYear();
  const m = String(firstOfNext.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}
// Substitui: new Date().toISOString().split('T')[0]
```

Usa construtor local (não UTC), seguro para qualquer mês e fuso Brasil.

---

## 3. Exportar tabela de valores do mapa em PDF

### src/lib/mapaValoresPdf.ts (novo)
```ts
export function exportMapaValoresPdf(
  empNome: string,
  allUnidades: { bloco: string; unidade: string }[],
  valores: ValoresMap
): void
```

- **Filtro:** `valor_venda != null || valor_avaliacao != null`
- **Ordenação:** natural sort (localCompare com `{ numeric: true }`) por bloco, depois unidade — evita `"B10" < "B9"` lexicográfico
- **Colunas:** Bloco | Unidade | Valor de Venda | Valor de Avaliação
- Valores nulos exibidos como `"—"`
- **Nome do arquivo:** `mapa-valores-{empNome}-{YYYY-MM-DD}.pdf`
- Cabeçalho: logo Domma + nome do empreendimento + data de geração
- Rodapé: "Página X de Y"

### MapaDisponibilidade.tsx
- Botão "Exportar PDF" ao lado de "Importar valores"
- Visível apenas para `canManage` (isAdmin || isGerente)
- Desabilitado quando `Object.keys(valores).length === 0`

---

## 4. Fluxo de Aprovação

### 4a. Migration SQL: `supabase/migrations/20260527_aprovacao_simulacoes.sql`

```sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_aprovador BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.simulacoes
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'aguardando_aprovacao', 'aprovada', 'rejeitada')),
  ADD COLUMN IF NOT EXISTS aprovado_por UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS aprovado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS motivo_rejeicao TEXT;

-- Recria políticas unificadas
DROP POLICY IF EXISTS "Admins can view all simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can view own simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can update own simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can delete own simulacoes" ON public.simulacoes;

CREATE POLICY "simulacoes_select" ON public.simulacoes
  FOR SELECT USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'gerente')
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );
-- Nota: aprovador tem acesso de leitura a TODAS as simulações (não filtrado por status no RLS).
-- A tela Aprovacoes.tsx filtra por status = 'aguardando_aprovacao' na query. Acesso amplo é intencional.

CREATE POLICY "simulacoes_update" ON public.simulacoes
  FOR UPDATE USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'gerente')
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );

CREATE POLICY "simulacoes_delete" ON public.simulacoes
  FOR DELETE USING (
    (auth.uid() = user_id AND status = 'rascunho')
    OR has_role(auth.uid(), 'admin')
  );
```

**Após migration:** executar `supabase gen types typescript --linked > src/integrations/supabase/types.ts` para atualizar os tipos gerados. Ou atualizar manualmente a interface `Database["public"]["Tables"]["profiles"]["Row"]` e `["simulacoes"]["Row"]` em `types.ts`.

### 4b. AuthContext.tsx
- `UserProfile` interface: adicionar `is_aprovador?: boolean`
- `AuthContextValue` interface: adicionar `isAprovador: boolean`
- `fetchUserData`: a query `select('*')` já retorna `is_aprovador`; mapear `isAprovador = data.is_aprovador ?? false`
- Expor `isAprovador` no provider value

### 4c. MeusRegistros.tsx

**SimulacaoRecord interface:** adicionar `status: string` e `motivo_rejeicao: string | null`

**fetchSimulacoes query:** adicionar `status, motivo_rejeicao` ao select:
```ts
.select('id, created_at, cliente_nome, empreendimento, valor_venda, pro_soluto_final, dados_completos, status, motivo_rejeicao')
```

**Badge de status por linha:**

| status | Badge |
|--------|-------|
| rascunho | cinza — "Rascunho" |
| aguardando_aprovacao | âmbar — "Aguardando Aprovação" |
| aprovada | verde — "Aprovada" |
| rejeitada | vermelho — "Rejeitada" (com `title={motivo_rejeicao}` no elemento) |

**Botões por linha (substituem o único FileDown existente):**
- **"Enviar para Aprovação"**: visível quando `status === 'rascunho'`; UPDATE `status = 'aguardando_aprovacao'`
- **"↓ Prévia"** (marca d'água): visível quando `dados_completos != null`; chama `generatePaymentFlowPdf(data, true)`
- **"↓ Oficial"**: visível apenas quando `status === 'aprovada'`; chama `generatePaymentFlowPdf(data)` ou `generatePaymentFlowPdf(data, false)`
- **Excluir**: visível apenas quando `status === 'rascunho'`

**Botão Duplicar:** mantido para todos os status — o registro duplicado nasce sempre como `rascunho` (DEFAULT do banco). Metadados de aprovação (`aprovado_por`, `aprovado_em`, `motivo_rejeicao`) **não** são copiados pelo insert (ficam null/default).

### 4d. pdfGenerator.ts — marca d'água

Assinatura:
```ts
export async function generatePaymentFlowPdf(data: PdfData, watermark?: boolean): Promise<void>
```

`PdfData` interface não muda. Chamadas existentes sem segundo argumento continuam funcionando (`watermark = undefined` trata-se como `false`).

Quando `watermark === true`, após gerar todas as páginas:
```ts
for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
  pdf.setPage(i);
  pdf.setGState(new GState({ opacity: 0.15 }));
  pdf.setTextColor(120, 120, 120);
  pdf.setFontSize(38);
  pdf.text('CÓPIA NÃO OFICIAL', PW / 2, PH / 2, { angle: 45, align: 'center' });
}
```

### 4e. Aprovacoes.tsx — nova página `/dashboard/aprovacoes`

**Visível no sidebar apenas para `isAprovador === true`** (novo item com ícone `ClipboardCheck`).

**Query:**
```ts
supabase.from('simulacoes')
  .select('id, created_at, cliente_nome, empreendimento, valor_venda, dados_completos, user_id')
  .eq('status', 'aguardando_aprovacao')
  .order('created_at', { ascending: false })
```

**Tabela:** Cliente | Empreendimento | Valor | Enviado em | Ações

**Ações por linha:**
- **"Revisar"** → `generatePaymentFlowPdf(data, true)` (marca d'água)
- **"Aprovar"** → `AlertDialog` de confirmação → UPDATE `status='aprovada', aprovado_por=user.id, aprovado_em=now()`
- **"Rejeitar"** → Dialog com `<Textarea>` obrigatório, máx 500 chars → UPDATE `status='rejeitada', motivo_rejeicao=texto`

Após aprovar/rejeitar: remove o item da lista localmente (ou re-fetch).

### 4f. AdminUsuarios.tsx — toggle is_aprovador

- `UserRow` interface: adicionar `is_aprovador: boolean`
- SELECT query: já usa `select('*')` via join — verificar e incluir `is_aprovador` explicitamente
- Nova coluna "Aprovador" na tabela de usuários: `<Switch checked={user.is_aprovador} onCheckedChange={(v) => toggleAprovador(user.id, v)} />`
- Função `toggleAprovador`: `UPDATE profiles SET is_aprovador = v WHERE user_id = ?`
- Visível apenas para admin

---

## Ordem de implementação
1. **Item 2** — ProposalContext (1 função, risco zero)
2. **Item 1** — Sidebar + MeusRegistros + guard de rota
3. **Item 3** — mapaValoresPdf.ts + botão no mapa
4. **Item 4** — migration → types → AuthContext → pdfGenerator watermark → MeusRegistros → Aprovacoes.tsx → AppSidebar → AdminUsuarios toggle
