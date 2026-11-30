# Bancos de dados e procedures

Todos SQL Server, acessados pelo pacote `mssql` 6.2.0 via connection string montada no topo de cada
controller. **As senhas estão no código-fonte e no histórico do git; não as copie para nenhum outro lugar**
(ver R-01 em [05-riscos-e-debitos.md](05-riscos-e-debitos.md)).

## Conexões

| Controller | Servidor (host,porta) | Banco | Usuário |
|---|---|---|---|
| `Documento.js`, `Portaria.js` | `191.238.219.249,1822` | `manbrape_pro` | `ace4` |
| `NfControle.js` | `191.238.219.249,1822` | `royce` | `Internet` |
| `NfControleDS.js` | `191.252.157.184,1822` | `Airo_DsAruja_Pro` | `ace4` (há outro par de credenciais comentado no arquivo) |
| `Separacao/Pedidos.js` | `191.242.243.14,1844` | `royce_ctg` | `ace4` |

Sufixo `_pro` sugere **produção**. Não há configuração para homologação/local.

## Procedures chamadas

| Procedure | Banco | Tipo _(pela convenção do ERP)_ | Parâmetros | Rota |
|---|---|---|---|---|
| `Sc_Ger_I_Portaria` | manbrape_pro | I = inclusão | `V_Id_Portaria` int, `V_Id_Horario`, `V_Veiculo`, `V_Placa`, `V_Condutor`, `V_Flg_Tipo`, `V_Empresa`, `V_Documento`, `V_Flg_Origem`, `V_Cracha` (varchar) | `POST /Portaria` |
| `Sc_Ger_S_Portaria_Doc_Entrada` ([definição](07-procedures.md#sc_ger_s_portaria_doc_entrada)) | manbrape_pro | S = seleção | `V_Documento` char(14) | `GET /PedirDocumento`, `GET /Documento` |
| `Sc_Ger_S_Portaria_Doc` | manbrape_pro | S | `V_Documento` | `GET /DadosDoc` |
| `Sc_Ger_S_Portaria_Doc_Saida` | manbrape_pro | S | `V_Cracha` | `GET /Saida` |
| `Sc_Ger_M_PortariaArquivo` ([definição](07-procedures.md#sc_ger_m_portariaarquivo)) | manbrape_pro | M = manutenção | `V_TpOperacao` char(1), `V_Documento` char(14), `V_Id_Arquivo` int, `V_Id_TpArquivo` int, `V_Descricao` varchar(100), `V_TpArq` varchar(5), `V_Conteudo` image | `POST /InserirDocumento` |
| `SE_ROY_App_M_EmbarqueAponta` | royce | M (específica Royce) | `V_Chave` | `POST /nf/nota` |
| `Sc_Mob_M_TesteCodigoBarra` | Airo_DsAruja_Pro | M (mobile) | `V_CodigoBarra` | `POST /ds/nf/nota` |
| `SE_ROY_App_S_Sep1` | royce_ctg | S | `V_Id_Codigo` int | `GET /separacao/pedidos` |
| `SE_ROY_App_S_Sep2` | royce_ctg | S | `V_Id_Pedido` int | `GET /separacao/pedidos/item` |

Prefixos: `Sc_` = procedure padrão do ERP; `SE_ROY_` = procedure específica (customização) da Royce;
`Ger` = módulo geral; `Mob` = mobile. Letra após o módulo: `I` inclusão, `S` seleção, `M` manutenção
_(inferência pela convenção do ERP Ace4)_.

Procedures do ERP chamadas indiretamente (definições em [07-procedures.md](07-procedures.md)):
`Sc_Ger_S_Arquivo` (leitura de qualquer arquivo do ERP, chamada pela `_Doc_Entrada`), `SC_Ger_M_NovoLanc`
(numerador, tipo 110 = arquivo) e `Sc_Ger_M_Arquivo` (gravação; texto ainda não recebido, pedido db/006).

## Tabelas conhecidas

Estrutura completa em [tabelas-arquivo-portaria.md](../db/definicoes/tabelas-arquivo-portaria.md) (`sp_help`
de 2026-11-30, origem `Airo_DsAruja_Hml`).

| Tabela | Papel | Pontos-chave |
|---|---|---|
| `Tc_Ger_Arquivo` | arquivos de todo o ERP (35 tabelas apontam para ela) | `Id_Arquivo` sem identity (numerador 110); `TpArq varchar(5) not null`; `Conteudo image null` (pode estar em `<banco>_Doc*` ou em `Caminho_Fisico`) |
| `Tc_Ger_Portaria_Doc` | documento do visitante → foto | PK `(Documento char(14), Id_Arquivo)`: várias fotos por documento |

## Regras ao mexer no banco

- Seguir `C:\Users\matth\source\repos\Ace4\CLAUDE.md`: só `select`/`insert` sem autorização;
  `exec` de procedure, `update`, `delete`, `alter` etc. exigem autorização explícita **para o caso**.
- Chamar a rota `POST` da API equivale a `exec` de procedure de manutenção em produção: mesma regra.
- Para entender um retorno, leia a definição da procedure (`sp_helptext` / `object_definition`) em vez de
  executá-la.
- SQL entregue ao usuário segue o padrão de formatação do `CLAUDE.md` da pasta Ace4 (minúsculas, sem `dbo.`,
  sem `;`).
