# Arquitetura

## Estrutura

```
package.json            scripts.start = nodemon src/index.js
src/
  index.js              cria o app Express, body JSON (20 MB), monta as rotas, escuta na porta 3333
  routes.js             tabela de rotas → métodos dos controllers
  padrao.js             ValidaRequisicao(): confere header Authorization == "RoyceApp"
  Controllers/
    Documento.js        portaria: documentos (5 handlers), banco manbrape_pro
    Portaria.js         portaria: registro de evento, banco manbrape_pro
    NfControle.js       apontamento de embarque Royce, banco royce
    NfControleDS.js     apontamento DS Plastic, banco Airo_DsAruja_Pro
    Separacao/Pedidos.js  separação: pedidos e itens, banco royce_ctg
```

Sem camadas: nada de services, repositories, DTOs, validação de esquema, middleware de erro ou logger.

## Fluxo de uma requisição (todos os handlers seguem o mesmo molde)

```
cliente ──HTTP──▶ Express (json 20MB) ──▶ routes.js ──▶ handler
                                                      │
                             padrao.ValidaRequisicao ─┤ header != "RoyceApp" → 203 {success:false}
                                                      │
                     sql.connect(connStr do arquivo) ─┤ pool GLOBAL do mssql
                                                      │
                 pool.request().input("V_...", tipo, valor)...execute("<proc>")
                                                      │
                        sql.close(); 200 recordset ◀──┤
                                                      │
                          catch: sql.close(); 404 { Mensagem }
```

O bloco de tratamento de erro está **copiado em todos os 10 handlers**:

```js
if (typeof err == typeof "")              → 404 { Mensagem: err }
else if (err.originalError != null)       → 404 { Mensagem: err.originalError.info.message }
else                                      → 404 { Mensagem: err }
```

## Pontos de projeto que importam

- **Pool global compartilhado.** `sql.connect()` / `sql.close()` atuam sobre a conexão global do `mssql`,
  e cada requisição abre e fecha. Com requisições concorrentes, uma pode fechar a conexão que outra está
  usando, e controllers apontam para bancos diferentes usando o mesmo objeto global. Ver R-03.
- **Retorno dentro do `.then` não interrompe a cadeia.** Em `Imagem` e `IncluiDoc`, o `return
  response.status(...)` dentro do primeiro `.then` passa o objeto `response` para o `.then` seguinte.
- **Status HTTP não semântico:** 203 para auth negada, 404 para qualquer erro.
- **Sem configuração externa:** porta e connection strings fixas no código; não há `.env`/`process.env`.

## Execução e deploy

- `npm start` → `nodemon src/index.js` (recarrega ao alterar arquivos; não é ideal em produção).
- `pm2` está nas dependências; o deploy provavelmente é `pm2 start src/index.js` ou `pm2` chamando o
  `npm start` _(inferência: não há `ecosystem.config.js` no repositório)_.
- Porta **3333** (era 9001 até `4d33801`). Sem HTTPS na aplicação: se houver, é no proxy/servidor.
- Logs: `console.log` (em `Portaria`, `NfControle`, e nos `catch` de `IncluiDoc`/`Saida`). Sem nível,
  sem correlação, e `Portaria` loga horário e o `NfControle` loga o erro inteiro.
