# Visão geral

## O que é

`RoycePortariaApi` (nome no `package.json`, versão `1.0.0`) é uma API REST fina que expõe procedures do ERP
da **Ace4 Tecnologia** para aplicativos de campo do cliente **Royce** e de empresas atendidas no mesmo
contexto (bancos `manbrape_pro`, `royce`, `royce_ctg` e `Airo_DsAruja_Pro`).

A API não tem regra de negócio relevante: ela autentica a chamada por um header fixo, converte os
parâmetros da requisição em parâmetros `V_*` da procedure e devolve o `recordset` em JSON. **A regra de
negócio real está nas procedures do banco**, que não estão neste repositório.

## Módulos de negócio

| Módulo | Rotas | Banco | Para que serve |
|---|---|---|---|
| **Portaria: registro** | `POST /Portaria` | `manbrape_pro` | Registra um evento de portaria: veículo, placa, condutor, empresa, documento, crachá, tipo (`Flg_Tipo`) e origem (`Flg_Origem`) _(inferência: entrada/saída de visitantes e veículos)_ |
| **Portaria: documentos** | `GET /PedirDocumento`, `GET /DadosDoc`, `GET /Documento`, `POST /InserirDocumento`, `GET /Saida` | `manbrape_pro` | Consulta dados e imagem do documento de entrada de uma pessoa, grava/altera arquivo (foto do documento, em base64) e consulta a saída pelo crachá |
| **NF Controle (Royce)** | `POST /nf/nota` | `royce` | Aponta o embarque a partir da chave/número da nota fiscal lida no app (`SE_ROY_App_M_EmbarqueAponta`) |
| **NF Controle (DS Plastic)** | `POST /ds/nf/nota` | `Airo_DsAruja_Pro` | Mesmo fluxo para a DS Plastic (Arujá); hoje chama a procedure `Sc_Mob_M_TesteCodigoBarra` _(o nome sugere procedure de teste em produção: confirmar)_ |
| **Separação de pedidos** | `GET /separacao/pedidos`, `GET /separacao/pedidos/item` | `royce_ctg` | App de separação: lista pedidos por código (`SE_ROY_App_S_Sep1`) e itens de um pedido (`SE_ROY_App_S_Sep2`) |
| **Monitoramento** | `GET /UptimeRobot` | nenhum | Health check simples (`{ "msg": "ok" }`) para o UptimeRobot |

## Quem consome

- Clientes que enviam `Authorization: RoyceApp` _(inferência: apps mobile da Royce: portaria,
  coletor de NF e separação)_. Os apps não estão neste repositório.
- `GET /Documento` é chamado com a autorização na **query string**, o que indica uso direto em
  `<img src="...">` ou componente de imagem que não envia headers.
- UptimeRobot, em `/UptimeRobot`.

## Fora do escopo deste repositório

- Lógica das procedures (`Sc_Ger_*`, `SE_ROY_App_*`, `Sc_Mob_*`): mora no banco do ERP.
- Os aplicativos clientes.
- Infraestrutura de hospedagem (proxy reverso, HTTPS, PM2/serviço): não há arquivo de deploy no repo.

## Stack

| Item | Versão (lock) | Observação |
|---|---|---|
| Node.js | não fixada | máquina local: v24.13.0; nenhum `engines` no `package.json` |
| express | 4.17.1 | body JSON com limite de 20 MB (imagens base64) |
| mssql | 6.2.0 (tedious 6.7.0) | usa o pool **global** (`sql.connect` / `sql.close`) |
| nodemon | 2.0.4 | é o `npm start`, inclusive fora de desenvolvimento |
| pm2 | 4.4.0 | dependência declarada, sem `ecosystem.config` no repo |

## Histórico

| Commit | Data | Autor | O que fez |
|---|---|---|---|
| `9535edd` | 2024-01-24 | | "1 versao": código inicial |
| `79a83e0` | 2024-01-24 | | `.gitignore` (só `node_modules/*`) |
| `4d33801` | 2026-06-09 | Ace4Lucas | "Fix correção de bug": porta de `9001` para **`3333`**, reformatação do `index.js`, `package-lock.json` regenerado (lockfile v3) |
| _não commitado_ | | | Reformatação estilo Prettier de todos os `src/**/*.js` (aspas duplas, vírgula final, quebra de linha LF). Sem mudança de comportamento observada no `git diff -w` |

A troca de porta `9001 → 3333` em `4d33801` exige que proxy reverso/firewall/UptimeRobot apontem para a
nova porta _(verificar no servidor)_.
