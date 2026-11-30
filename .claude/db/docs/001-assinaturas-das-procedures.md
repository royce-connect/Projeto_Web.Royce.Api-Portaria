# 001: Assinaturas e result sets das 9 procedures

- Status: pendente
- Origem: T016, T024, T031 (spec 001-bun-elysia-rewrite); data-model.md marcações ⛔ db/001
- Bancos: `manbrape_pro`, `royce`, `royce_ctg`, `Airo_DsAruja_Pro`
- Por que precisa: os descritores tipados e as procedures falsas do contêiner de teste precisam ter
  exatamente os mesmos parâmetros (nome, tipo, tamanho, output) e as mesmas colunas de retorno (nome,
  tipo, nulidade) das reais. Também define os valores válidos de `Flg_Tipo`, `Flg_Origem` e `TpOperacao`.

## Script (somente leitura)

Rodar em cada banco, trocando a lista de procedures conforme a tabela abaixo.

| Banco | Procedures |
|---|---|
| `manbrape_pro` | `Sc_Ger_I_Portaria`, `Sc_Ger_S_Portaria_Doc_Entrada`, `Sc_Ger_S_Portaria_Doc`, `Sc_Ger_S_Portaria_Doc_Saida`, `Sc_Ger_M_PortariaArquivo` |
| `royce` | `SE_ROY_App_M_EmbarqueAponta` |
| `royce_ctg` | `SE_ROY_App_S_Sep1`, `SE_ROY_App_S_Sep2` |
| `Airo_DsAruja_Pro` | `Sc_Mob_M_TesteCodigoBarra` |

```sql
select  o.name as Procedure_Nome, p.parameter_id, p.name as Parametro, type_name( p.user_type_id ) as Tipo,
        p.max_length, p.precision, p.scale, p.is_output, p.has_default_value
from    sys.parameters p
join    sys.objects o on o.object_id = p.object_id
where   o.name in ( 'Sc_Ger_I_Portaria', 'Sc_Ger_S_Portaria_Doc_Entrada', 'Sc_Ger_S_Portaria_Doc',
                    'Sc_Ger_S_Portaria_Doc_Saida', 'Sc_Ger_M_PortariaArquivo' )
order   by o.name, p.parameter_id

select  o.name as Procedure_Nome, r.column_ordinal, r.name as Coluna, r.system_type_name, r.is_nullable,
        r.error_message
from    sys.objects o
cross   apply sys.dm_exec_describe_first_result_set_for_object( o.object_id, 0 ) r
where   o.name in ( 'Sc_Ger_I_Portaria', 'Sc_Ger_S_Portaria_Doc_Entrada', 'Sc_Ger_S_Portaria_Doc',
                    'Sc_Ger_S_Portaria_Doc_Saida', 'Sc_Ger_M_PortariaArquivo' )
order   by o.name, r.column_ordinal
```

Se `error_message` vier preenchido (procedure com tabela temporária/SQL dinâmico), enviar a definição:

```sql
select object_definition( object_id( 'Sc_Ger_I_Portaria' ) ) as Definicao
```

## Resultado esperado / o que procurar

- Tipo e tamanho de cada `V_*` (ex.: `V_Id_Horario` é `varchar(…)` ou `datetime`?).
- Parâmetros que existem na procedure e o legado **não** envia (ficam com default?).
- Colunas e tipos do primeiro result set; se há mais de um result set.
- Em `Sc_Ger_S_Portaria_Doc_Entrada`: confirmar `Conteudo` (`image`/`varbinary`) e se `TpArq` vem junto.
- Mensagens e números de erro usados em `raiserror` (para `ProcedureFailed`).
- Valores aceitos de `Flg_Tipo`, `Flg_Origem`, `TpOperacao` (lidos na definição).

## Resultado (preenchido pelo usuário)

- 2026-11-27: definição de `Sc_Ger_M_PortariaArquivo` recebida (parâmetros, `TpOperacao` `I`/`D`,
  mensagens de `raiserror`, sem result set). Ver
  [07-procedures.md](../../project/07-procedures.md#sc_ger_m_portariaarquivo). As outras 8 seguem pendentes.
