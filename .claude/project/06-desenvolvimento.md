# Desenvolvimento

## Rodar localmente

```powershell
npm install
npm start          # nodemon src/index.js → http://localhost:3333
```

**Atenção:** não existe ambiente de teste. Subir a API localmente conecta nos **bancos de produção**
das connection strings. Rotas `GET` são consultas; rotas `POST` (`/Portaria`, `/InserirDocumento`,
`/nf/nota`, `/ds/nf/nota`) **gravam em produção**: só chame com autorização explícita para o caso.

Smoke test seguro (não toca o banco):

```powershell
curl.exe -s http://localhost:3333/UptimeRobot      # {"msg":"ok"}
curl.exe -s -i http://localhost:3333/DadosDoc       # 203 {"success":false,...} (sem header, não chega ao banco)
```

## Estado do working tree (2026-11-25)

Os 8 arquivos de `src/` estão modificados e não commitados: reformatação estilo Prettier (aspas duplas,
vírgula final, LF). `git diff -w` não mostra mudança de lógica além de linha em branco removida. Não há
`.prettierrc` no repo: se a reformatação for intencional, commitar a config junto, num commit só de estilo
(`style: ...`), separado de qualquer correção.

## Convenções do código existente

- CommonJS (`require`/`module.exports`), handlers `async` que usam cadeia `.then/.catch`.
- Nome do handler em PascalCase português (`Incluir`, `PedirDoc`, `DadosDoc`, `Saida`).
- Campos de entrada com o mesmo nome da coluna do ERP (`Id_Portaria`, `Flg_Tipo`); parâmetro da procedure
  = `V_` + nome do campo.
- Um arquivo de controller por banco/módulo, com a própria `connStr`.

## Como adicionar uma rota nova (padrão atual)

1. Criar o handler no controller do banco certo (ou novo arquivo em `src/Controllers/`).
2. Chamar `padrao.ValidaRequisicao` no início.
3. Mapear cada campo para `.input("V_<Campo>", sql.<Tipo>, valor)` e `.execute("<procedure>")`.
4. Registrar em `src/routes.js`.
5. Documentar em [02-endpoints.md](02-endpoints.md) e [03-banco-de-dados.md](03-banco-de-dados.md).

Prefira não copiar o bloco de erro de novo: se for criar a rota, aproveite para extrair o helper comum
(ver dívidas em [05-riscos-e-debitos.md](05-riscos-e-debitos.md)), com teste.

## Testes (a criar)

Não há suíte. Caminho recomendado sem depender de banco:

- Separar a execução da procedure numa função injetável (`executaProc(nome, params)`), passar um fake nos
  testes e testar com `supertest` + `node:test`: autenticação (203/sem header/valor errado), mapeamento de
  campos → parâmetros `V_*`, normalização de `Id_Horario`, formato de erro e de `/Documento`.
- Teste de integração real só contra um banco de homologação/cópia, com opt-in (`APP_E2E=1`).

## Regras do ambiente Ace4 que valem aqui

- Banco: só `select`/`insert` sem autorização; resto pede autorização caso a caso
  (`C:\Users\matth\source\repos\Ace4\CLAUDE.md`).
- Nunca gravar senha em arquivo novo; não repetir as que já estão no código em docs, logs ou commits.
- Commits em Conventional Commits, teste junto com o fix. Push/deploy só com OK explícito.
