# Contrato de erros

Uma única função `toHttpResponse(error: AppError, mode: "compat" | "strict")` aplica esta tabela.
Teste unitário tabular cobre **todas** as linhas nos dois modos; testes de integração cobrem ao menos uma
rota por linha.

| `AppError.kind` | Compat: status | Compat: corpo | Strict: status | Strict: corpo |
|---|---|---|---|---|
| `Unauthorized` | 203 | `{"success":false,"message":"Requisição não permitida!"}` (em `/Documento`: `"Não permitido"`) | 401 | idem |
| `Validation` | 404 | `{"Mensagem":"<campo>: <motivo>"}` | 400 | `{"Mensagem":...,"campo":"<campo>"}` |
| `NotFound` | 404 | `{"Mensagem":"Documento não encontrado"}` | 404 | idem |
| `ProcedureFailed` | 404 | `{"Mensagem":"<texto do raiserror>"}` | 422 | idem |
| `DatabaseUnavailable` | 404 | `{"Mensagem":"Banco de dados indisponível"}` | 503 | idem |
| `PayloadTooLarge` | 413 | `{"Mensagem":"Corpo da requisição maior que o permitido"}` | 413 | idem |
| `MalformedBody` | 400 | `{"Mensagem":"JSON inválido"}` | 400 | idem |
| `RouteNotFound` | 404 | `{"Mensagem":"Rota não encontrada"}` | 404 | idem |
| `Unexpected` | 404 | `{"Mensagem":"Erro interno"}` | 500 | idem |

Regras:
- `Mensagem` é sempre `string` (FR-019). Nunca contém host, connection string, stack ou nome de usuário de
  banco (FR-010).
- `ProcedureFailed.message` vem do erro de execução da procedure (`RequestError` com número de erro de
  usuário, ex. 50000 de `raiserror`); erros do driver de rede/login/timeout viram `DatabaseUnavailable`.
  A classificação exata é provada no teste SQL com contêiner (raiserror, login errado, timeout).
- Toda resposta de erro tem `x-request-id`; o log da requisição registra `kind` e, para `Unexpected`, a
  causa (sem dados pessoais).
