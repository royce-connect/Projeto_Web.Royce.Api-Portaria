# 003: Usuário de banco com permissão mínima

- Status: pendente
- Origem: T095 (runbook), risco R-01 (credenciais vazadas no histórico)
- Bancos: os quatro
- Por que precisa: a nova API deve usar um login que só consegue `exec` nas 9 procedures. As senhas atuais
  estão no código e no histórico do git e precisam ser **rotacionadas**. Criação de login/usuário e grants
  são alterações: **decisão e execução do DBA/usuário**, não do agente.

## Script de diagnóstico (somente leitura)

```sql
select  dp.name as Usuario, dp.type_desc, perm.permission_name, perm.state_desc,
        object_name( perm.major_id ) as Objeto
from    sys.database_permissions perm
join    sys.database_principals dp on dp.principal_id = perm.grantee_principal_id
where   dp.name in ( 'ace4', 'Internet' )
order   by dp.name, Objeto

select  r.name as Papel, m.name as Membro from sys.database_role_members drm
join    sys.database_principals r on r.principal_id = drm.role_principal_id
join    sys.database_principals m on m.principal_id = drm.member_principal_id
where   m.name in ( 'ace4', 'Internet' )
```

## Proposta para o DBA avaliar (NÃO executada pelo agente)

```sql
create role Rl_Api_Portaria

grant execute on Sc_Ger_I_Portaria to Rl_Api_Portaria
grant execute on Sc_Ger_S_Portaria_Doc_Entrada to Rl_Api_Portaria
grant execute on Sc_Ger_S_Portaria_Doc to Rl_Api_Portaria
grant execute on Sc_Ger_S_Portaria_Doc_Saida to Rl_Api_Portaria
grant execute on Sc_Ger_M_PortariaArquivo to Rl_Api_Portaria
```

(Repetir por banco com as procedures daquele banco; criar login próprio da API e incluí-lo no papel.)

## Resultado esperado / o que procurar

- Se `ace4`/`Internet` são `db_owner` ou têm permissões amplas (confirma a gravidade do R-01).
- Se as procedures dependem de permissões além de `execute` (SQL dinâmico, ownership chaining quebrado).

## Resultado (preenchido pelo usuário)

_pendente_
