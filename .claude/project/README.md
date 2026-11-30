# Royce Portaria API: contexto do projeto

Documentação de escopo, funcionalidades e contexto para quem (pessoa ou agente) for trabalhar neste
repositório. Levantada a partir do código em 2026-11-25 (commit `4d33801` + alterações locais não commitadas).

| Arquivo | Conteúdo |
|---|---|
| [01-visao-geral.md](01-visao-geral.md) | O que é, para quem, módulos de negócio, stack, histórico |
| [02-endpoints.md](02-endpoints.md) | Contrato de cada rota: método, autenticação, entrada, procedure, saída |
| [03-banco-de-dados.md](03-banco-de-dados.md) | Bancos SQL Server, procedures chamadas e mapeamento de parâmetros |
| [04-arquitetura.md](04-arquitetura.md) | Estrutura, fluxo de uma requisição, tratamento de erro, execução e deploy |
| [05-riscos-e-debitos.md](05-riscos-e-debitos.md) | Falhas de segurança, bugs latentes e dívidas técnicas encontradas |
| [06-desenvolvimento.md](06-desenvolvimento.md) | Como rodar, convenções, regras para mexer no projeto |
| [07-procedures.md](07-procedures.md) | Definições de procedures recebidas e análise do comportamento (`Sc_Ger_M_PortariaArquivo`) |

## Resumo em 30 segundos

- API HTTP em **Node.js + Express 4**, sem camada própria de regra de negócio: cada rota valida um header
  fixo e repassa os parâmetros para uma **stored procedure** do ERP da Ace4 em **SQL Server** (`mssql`).
- Atende apps (provavelmente mobile, cliente `RoyceApp`) de **portaria**, **apontamento de embarque por NF**
  e **separação de pedidos**, em quatro bancos de três servidores diferentes.
- 11 rotas, ~600 linhas, **sem testes, sem lint, sem README, sem variáveis de ambiente**.
- Credenciais de banco estão **fixas no código e no histórico do git**: tratar como comprometidas
  (ver [05-riscos-e-debitos.md](05-riscos-e-debitos.md)). Esta documentação não reproduz nenhuma senha.

## Legenda usada nos documentos

- **Fato:** lido diretamente no código ou no git.
- **Inferência:** dedução a partir de nomes e padrões; marcada como _(inferência)_. Confirme com o time
  antes de tomar decisão com base nela.
