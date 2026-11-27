# Golden do legado

Gerados por `bun run characterize` (`tests/characterization/legacy-harness.cjs`): o código legado real
(`src/routes.js`, Express 4.17.1 do `package-lock.json`) executado com `mssql` falso e guard de rede.
Um arquivo por cenário de `tests/contract/scenarios.json`. Regravar só com `UPDATE_SNAPSHOTS=1` e revisar o
diff como código.

Cada golden traz `response` (status, content-type sem charset, corpo), `connects` (bancos em que o legado
abriu conexão), `calls` (procedure e parâmetros exatos com tipo) e `unhandled` (erros não tratados no
processo legado durante o cenário).

**Limite do oráculo:** respostas que dependem do formato interno de erro do driver
(`portaria.erro-driver-sem-original`) e a validação de `Int` (`separacao.pedidos-codigo-invalido`) refletem
o falso, não o `mssql` real; ambas são cobertas por decisões (D-04, D-09) e não por paridade.

## Revisão (T013, 2026-11-25) — achados em relação a `.claude/project/02-endpoints.md`

| # | Cenário | Observado no legado | Antes documentado | Consequência |
|---|---|---|---|---|
| F-01 | `documento.auth-errada`, `documento.auth-so-no-header` | 203 `{"success":false,"message":"Não permitido"}` | mensagem igual às outras rotas | contrato corrigido: a recusa de `/Documento` tem mensagem própria |
| F-02 | `documento.zero-linhas` | **sem resposta** (`writeHead(200)` antes do `TypeError`; o `catch` lança `ERR_HTTP_HEADERS_SENT`) | 404 `{"Mensagem":{}}` | **defeito novo R-10**; D-07 passa a corrigir uma requisição pendurada |
| F-03 | `documento.auth-errada` | abre conexão com `manbrape_pro` antes de validar, não executa procedure, `ERR_HTTP_HEADERS_SENT` não tratado | "consulta o banco" | R-05 confirmado com precisão: conexão aberta sem autorização |
| F-04 | `portaria.sem-content-type` | corpo ignorado → 404 `{"Mensagem":{}}` e conexão aberta | "tratado como `{}`" | confirmado |
| F-05 | `portaria.sem-horario` | `TypeError` → 404 `{"Mensagem":{}}`, conexão aberta, nenhuma procedure | idem | confirmado (R-07, D-03) |
| F-06 | `portaria.conexao-falha-sem-detalhe` | sem resposta + `TypeError` não tratado | R-04 | confirmado |
| F-07 | `inserirdocumento.base64-corrompido` | bytes corrompidos enviados à procedure, 200 | R-06 | confirmado |
| F-08 | `separacao.*` | `Int` chega ao driver como texto (`"10"`, `"abc"`) | — | conversão é do driver; D-04 |
| F-09 | `dadosdoc.query-repetida` | array `["a","b"]` enviado como `VarChar` | indefinido | D-11 |
| F-10 | `pedirdocumento.sucesso` | `Buffer` → `{"type":"Buffer","data":[...]}`, data → ISO UTC, decimal → número | T-07 | confirmado |
| F-11 | `rota.inexistente`, `portaria.json-malformado`, `portaria.corpo-maior-que-20mb` | HTML do Express (404/400/413) | D-10 | confirmado |
| F-12 | `portaria.rota-minuscula-com-barra` | `/portaria/` atendida | FR-002 | confirmado |
| F-13 | `documento.imagem-png` | `content-type: image/jpg` para PNG | D-06 | confirmado |
