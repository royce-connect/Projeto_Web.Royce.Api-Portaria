# Definições de objetos do banco (como recebidas)

Texto de procedures e estrutura de tabelas **colados pelo usuário**, guardados sem reformatação para servir
de fonte. O agente não executou nada no banco (trava do `CLAUDE.md` do projeto). A análise de cada um está em
[07-procedures.md](../../project/07-procedures.md) e [03-banco-de-dados.md](../../project/03-banco-de-dados.md).

| Arquivo | Objeto | Recebido em | Banco de origem do texto |
|---|---|---|---|
| [Sc_Ger_S_Portaria_Doc_Entrada.sql](Sc_Ger_S_Portaria_Doc_Entrada.sql) | procedure (leitura da foto do documento) | 2026-11-30 | `Airo_DsAruja_Hml` (ver nota) |
| [Sc_Ger_S_Arquivo.sql](Sc_Ger_S_Arquivo.sql) | procedure (leitura genérica de arquivo do ERP) | 2026-11-30 | idem |
| [SC_Ger_M_NovoLanc.sql](SC_Ger_M_NovoLanc.sql) | procedure (numerador de lançamentos) | 2026-11-30 | idem |
| [tabelas-arquivo-portaria.md](tabelas-arquivo-portaria.md) | `Tc_Ger_Arquivo`, `Tc_Ger_Portaria_Doc` (`sp_help`) | 2026-11-30 | idem |

`Sc_Ger_M_PortariaArquivo` foi recebida em 2026-11-27 e está transcrita em
[07-procedures.md](../../project/07-procedures.md#sc_ger_m_portariaarquivo). A versão recebida em 2026-11-30 é
idêntica (V6246).

**Nota sobre a origem:** as chaves estrangeiras do `sp_help` apontam para `Airo_DsAruja_Hml` (homologação),
e a API de portaria usa `manbrape_pro`. É **inferência** que os dois bancos têm a mesma versão dessas
procedures. A versão em `manbrape_pro` precisa ser conferida pelo pedido
[db/006](../docs/006-versao-procedures-arquivo-manbrape.md).

Dados de amostra de `Tc_Ger_Arquivo` (notas fiscais) foram recebidos junto, mas **não são guardados aqui**.
Só o que importa para a análise foi resumido em `tabelas-arquivo-portaria.md`: grafia de `TpArq` e assinatura
dos primeiros bytes.
