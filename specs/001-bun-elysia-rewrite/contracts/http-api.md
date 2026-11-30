# Contrato HTTP

Fonte de verdade executável: schemas TypeBox em `app/src/http/schemas/` e golden do legado em
`app/tests/contract/golden/legacy/`. Este documento é o resumo legível. Respostas abaixo são do **modo
compatível** (padrão); o modo estrito muda só os status de erro (ver `error-mapping.md`).

## Regras gerais

| Regra | Valor |
|---|---|
| Porta | `PORT` (padrão 3333) |
| Caixa da rota / barra final | indiferentes (`/portaria/` = `/Portaria`) |
| Autenticação | header `Authorization` ∈ `API_CLIENT_TOKENS` (comparação exata, sensível a caixa) |
| Recusa de autenticação | `203` `{"success":false,"message":"Requisição não permitida!"}`; em `GET /Documento` a mensagem é `"Não permitido"` (golden F-01) |
| Sucesso | `200` `application/json` com `Row[]` (primeiro result set, `toLegacyJson`) |
| Erro | `404` `{"Mensagem":"<texto>"}` (`Mensagem` sempre string) |
| Corpo | JSON, até `BODY_LIMIT_BYTES` (20 MiB); sem `Content-Type` JSON → tratado como `{}` |
| Header de resposta | `x-request-id` em todas as respostas |

## Rotas

| # | Método e rota | Auth | Entrada (data-model) | Procedure (banco) | Sucesso |
|---|---|---|---|---|---|
| 1 | `GET /PedirDocumento` | header | `ConsultaDocumento` (query) | `Sc_Ger_S_Portaria_Doc_Entrada` (manbrape) | `Row[]`, `Conteudo` como `{"type":"Buffer","data":[...]}` |
| 2 | `GET /DadosDoc` | header | `ConsultaDocumento` (query) | `Sc_Ger_S_Portaria_Doc` (manbrape) | `Row[]` |
| 3 | `GET /Documento` | **query** `Authorization` | `ConsultaDocumento` (query) | `Sc_Ger_S_Portaria_Doc_Entrada` (manbrape) | `200` bytes, `content-type` pela assinatura do conteúdo, depois `TpArq` (D-06; regra em `specs/002-formato-webp/contracts/get-documento.md`) |
| 4 | `POST /InserirDocumento` | header | `ArquivoDocumento` (body) | `Sc_Ger_M_PortariaArquivo` (manbrape) | `Row[]` |
| 5 | `GET /Saida` | header | `ConsultaSaida` (query) | `Sc_Ger_S_Portaria_Doc_Saida` (manbrape) | `Row[]` |
| 6 | `POST /Portaria` | header | `EventoPortaria` (body) | `Sc_Ger_I_Portaria` (manbrape) | `Row[]` |
| 7 | `POST /nf/nota` | header | `NotaEmbarque` (body) | `SE_ROY_App_M_EmbarqueAponta` (royce) | `Row[]` |
| 8 | `POST /ds/nf/nota` | header | `NotaEmbarque` (body) | `Sc_Mob_M_TesteCodigoBarra` (ds) | `Row[]` |
| 9 | `GET /separacao/pedidos` | header | `ConsultaPedidos` (query) | `SE_ROY_App_S_Sep1` (royceCtg) | `Row[]` |
| 10 | `GET /separacao/pedidos/item` | header | `ConsultaItens` (query) | `SE_ROY_App_S_Sep2` (royceCtg) | `Row[]` |
| 11 | `GET /UptimeRobot` | nenhuma | — | — | `200` `{"msg":"ok"}` |

Rotas novas (não existiam no legado, não afetam os apps):

| Método e rota | Auth | Resposta |
|---|---|---|
| `GET /health/ready` | header | `200` `{"status":"ready","databases":{"manbrape":"up",...}}` ou `503` com `"down"` no banco afetado; nunca host/usuário |

## Exemplos

`POST /Portaria`

```http
POST /Portaria HTTP/1.1
Authorization: <token de cliente>
Content-Type: application/json

{"Id_Portaria":1,"Id_Horario":"2024-01-24T9:05:00","Placa":"ABC1D23","Condutor":"José D'Ávila","Flg_Tipo":"E","Cracha":"123"}
```

Gateway recebe: `Sc_Ger_I_Portaria` com `V_Id_Portaria=1`, `V_Id_Horario="2024-01-24T09:05:00"`,
`V_Placa="ABC1D23"`, `V_Condutor="José D'Ávila"`, `V_Flg_Tipo="E"`, `V_Cracha="123"` e os demais `null`.

`GET /Documento?Documento=123&Authorization=<token>` → `200`, `content-type: image/jpeg`, corpo = bytes.

Recusa (qualquer rota protegida): `203` `{"success":false,"message":"Requisição não permitida!"}`.
