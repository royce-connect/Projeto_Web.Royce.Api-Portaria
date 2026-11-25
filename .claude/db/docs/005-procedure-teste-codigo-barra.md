# 005: `Sc_Mob_M_TesteCodigoBarra` é a procedure definitiva da DS Plastic?

- Status: pendente
- Origem: R-09, US3 cenário 2, T069
- Banco: `Airo_DsAruja_Pro`
- Por que precisa: o nome sugere procedure de teste ligada à rota de produção `POST /ds/nf/nota`. A
  reescrita mantém a mesma procedure (paridade), mas precisa saber se há outra definitiva.

## Script (somente leitura)

```sql
select  name, create_date, modify_date from sys.procedures
where   name like '%CodigoBarra%' or name like '%Embarque%'
order   by modify_date desc

select object_definition( object_id( 'Sc_Mob_M_TesteCodigoBarra' ) ) as Definicao
```

## Resultado esperado / o que procurar

- Se existe procedure equivalente à `SE_ROY_App_M_EmbarqueAponta` no banco da DS.
- Se `Sc_Mob_M_TesteCodigoBarra` grava algo ou só valida.
- Confirmação do responsável de negócio sobre qual usar.

## Resultado (preenchido pelo usuário)

_pendente_
