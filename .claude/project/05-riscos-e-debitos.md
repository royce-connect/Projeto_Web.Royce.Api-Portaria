# Riscos, bugs latentes e dívidas técnicas

Levantamento por leitura de código em 2026-11-25. **Nada aqui foi corrigido nem executado contra o
banco**; itens marcados "não reproduzido" precisam de reprodução antes de qualquer correção (ciclo de bug do
`CLAUDE.md` global).

## Segurança

### R-01: Credenciais de banco no código e no histórico do git (Crítica)
- **Onde:** constante `connStr` em todos os controllers; `NfControleDS.js` ainda tem um segundo par de
  credenciais em comentário.
- **Impacto:** qualquer pessoa com acesso ao repositório (ou a uma cópia/fork/backup) tem acesso de
  escrita a quatro bancos de produção, em servidores expostos por IP público.
- **Correção recomendada:** rotacionar as senhas (o histórico já vazou; remover do código não basta),
  mover para variáveis de ambiente (`process.env.DB_MANBRAPE` etc.), usar usuário de banco com permissão
  só de `exec` nas procedures usadas, e avaliar limpeza do histórico (`git filter-repo`) com o time.

### R-02: Autenticação por segredo fixo e público (Alta)
- `Authorization: RoyceApp` é o mesmo valor para todos os clientes, está no código e embarcado nos apps.
  Não há usuário, expiração, revogação nem limite de taxa.
- `GET /Documento` aceita o segredo na **query string** (fica em logs de proxy, histórico e cache).
- Qualquer um com o valor consulta documentos/fotos de pessoas pelo número do documento (dado pessoal:
  LGPD) e grava registros de portaria e embarque.
- Sem HTTPS na aplicação: confirmar se o proxy faz TLS; senão o segredo e as imagens trafegam em claro.

### R-10: `/Documento` sem linhas deixa a requisição pendurada (Média, reproduzido)
- `writeHead(200)` roda antes de ler `recordset[0].Conteudo`; com zero linhas o `TypeError` cai no `catch`,
  que tenta responder 404 com headers já enviados (`ERR_HTTP_HEADERS_SENT`, não tratado). O cliente fica
  sem resposta até o timeout. Reproduzido pelo harness de caracterização (golden `documento.zero-linhas`).

### R-08: Vazamento de detalhes internos no erro (Média)
- O 404 devolve a mensagem crua do SQL Server (nomes de objetos, constraints) ou o objeto de erro.

## Bugs latentes

### R-03: Pool global aberto/fechado por requisição (Alta, não reproduzido)
- `sql.connect(connStr)` + `sql.close()` usam a conexão **global** do `mssql`. Duas requisições
  simultâneas: a primeira a terminar fecha a conexão da outra → erro intermitente ("Connection is
  closed"/similar) devolvido como 404. Com rotas de bancos diferentes chegando juntas, a segunda pode ser
  executada no banco da primeira ou falhar, conforme o comportamento do `mssql` 6 para pool global já
  conectado.
- **Como reproduzir:** disparar em paralelo `GET /separacao/pedidos` e `GET /DadosDoc` (ambiente de
  teste) e observar erros/dados trocados.
- **Correção:** um `ConnectionPool` por banco, criado uma vez e reutilizado (`new sql.ConnectionPool(cfg).connect()`).

### R-04: Exceção dentro do `catch` deixa a requisição pendurada (Média)
- Se `err.originalError` existir sem `.info` (erros de conexão/timeout do tedious), `err.originalError.info.message`
  lança `TypeError` dentro do `catch`; a promise rejeita sem tratamento e o cliente fica sem resposta até
  timeout. Em Node ≥ 15, rejeição não tratada **derruba o processo** (o nodemon/pm2 reinicia).

### R-05: Resposta dupla em `GET /Documento` com autorização inválida (Média)
- O 203 é enviado dentro do primeiro `.then`, mas a cadeia continua: o próximo `.then` recebe o objeto
  `response`, `result.recordset[0]` lança `TypeError`, e o `catch` tenta enviar um 404 com headers já
  enviados (`ERR_HTTP_HEADERS_SENT`). Também abre conexão com o banco **antes** de validar a autorização.

### R-06: Mesmo padrão em `POST /InserirDocumento` (Baixa)
- O `try/catch` em volta de `Buffer.from(..., "base64")` nunca dispara (Node ignora caracteres inválidos
  em base64 em vez de lançar). Base64 corrompido vira um arquivo corrompido gravado sem erro.
- A spec 002 corrige o envio tratado (`PORTARIA_IMG_TRATAR=1`): base64 estrito e conteúdo decodificado como
  imagem antes de gravar. Desligado, o defeito continua (comportamento de hoje preservado de propósito).

### R-07: Entradas obrigatórias sem validação (Média)
- `POST /Portaria` sem `Id_Horario` → `TypeError` → 404 `{ "Mensagem": {} }`, mensagem inútil para o app.
- Nenhuma rota valida presença/formato; tudo é delegado à procedure.
- `GET /Documento` sempre responde `image/jpg`, mesmo se o arquivo gravado for PNG/PDF/**WebP** (`TpArq`).
  A leitura devolve `TpArq` (confirmado em 2026-11-30). A correção está especificada em
  [`specs/002-formato-webp`](../../specs/002-formato-webp/spec.md), com o rótulo pela assinatura do conteúdo
  e depois por `TpArq`, e corrige junto o R-10.

### R-09: Procedure "Teste" em rota de produção (verificar)
- `POST /ds/nf/nota` chama `Sc_Mob_M_TesteCodigoBarra`. Confirmar se é a procedure definitiva.

### Na procedure `Sc_Ger_M_PortariaArquivo` (leitura da definição em 2026-11-27, não reproduzido)

Ver [07-procedures.md](07-procedures.md#sc_ger_m_portariaarquivo).

#### R-11: Inclusão sem transação (Média)
- `SC_Ger_M_NovoLanc`, `Sc_Ger_M_Arquivo` e o `insert Tc_Ger_Portaria_Doc` rodam sem `begin tran`, e a API
  não abre transação. Se o vínculo falhar depois do arquivo gravado, o arquivo fica órfão. O retorno de
  `NovoLanc` não é verificado.

#### R-12: Foto duplicada por documento (Média)
- Cada `I` cria arquivo e vínculo novos, sem checar se o documento já tem foto. O app não bloqueia duplo
  toque na câmera. A PK de `Tc_Ger_Portaria_Doc` é `(Documento, Id_Arquivo)` e permite isso. Atualização em
  2026-11-30: `Sc_Ger_S_Portaria_Doc_Entrada` lê só o `max(Id_Arquivo)`, então aparece sempre a foto mais
  recente; as anteriores ficam gravadas sem uso (ocupando espaço).

#### R-13: Exclusão deixa o arquivo órfão (Baixa, `D` não é chamado hoje)
- `D` apaga só os vínculos em `Tc_Ger_Portaria_Doc` pelo documento; a exclusão do arquivo está comentada.

#### R-14: `@V_Documento char(14)` trunca sem erro (Média)
- Documento com mais de 14 caracteres é cortado; documentos diferentes com o mesmo prefixo compartilham
  vínculo e foto. Validar o tamanho na API antes de chamar a procedure. A leitura
  (`Sc_Ger_S_Portaria_Doc_Entrada`, `char(14)`) trunca do mesmo jeito.

#### R-15: Formato declarado não é conferido com o conteúdo (Baixa)
- `TpArq` é a extensão declarada pelo cliente. Nem a API nem a procedure conferem se o conteúdo é daquele
  tipo. Um WebP enviado com `TpArq = 'jpg'` fica gravado como `JPG`, e o ERP o oferece como JPEG.
- A spec 002 resolve o efeito na leitura da API (o rótulo vem da assinatura). Validar no envio mudaria o
  contrato dos apps e fica como melhoria futura.

#### R-16: `@V_TpArq varchar(5)` trunca sem erro (Baixa)
- Um tipo MIME no lugar da extensão (`'image/webp'`) chega como `'image'` e é gravado `IMAGE`. Hoje o app
  envia a extensão. Se mudar, a API deve validar antes de chamar.

### Na procedure `Sc_Ger_S_Arquivo` (ERP, leitura da definição em 2026-11-30, não reproduzido)

Ver [07-procedures.md](07-procedures.md#sc_ger_s_arquivo). Fora do escopo da API; registrado para o time
do ERP.

#### R-17: SQL dinâmico concatenado na leitura de arquivo externo (Média)
- Com `ARQ_DOC_GRAVAEXTERNO = 'S'`, o comando `OPENROWSET` é montado concatenando `Descricao`, `TpArq` e
  `Caminho_Fisico` sem escapar `'`. Uma descrição com apóstrofo (`D'Ávila`) quebra a leitura (injeção de SQL
  de segunda ordem), e o `catch` descarta o arquivo **sem aviso**: a foto "some". O mesmo acontece com
  `Id_TpArquivo >= 100` (`@Arq_TpArquivo varchar(2)`).
- Correção sugerida (ERP): `sp_executesql` com parâmetros para os valores e `quotename(..., '''')` para o
  caminho do `bulk`, ou registrar a falha em vez de engolir.

### Ambiente e gravação (levantados em 2026-11-30 para a spec 002, não reproduzidos)

#### R-18: Limites da Vercel menores que os da aplicação (Média, inferência)
- A API antiga roda na Vercel (`referencias/01` da spec 002). A documentação da Vercel limita o corpo da
  requisição de uma função a 4,5 MB, enquanto o código aceita 20 MB (`express.json`). Foto maior que isso em
  base64 é recusada pela plataforma antes de chegar à API, com uma resposta que o app não sabe exibir. O
  tratamento de imagem também consome CPU e tempo da função.
- Conferir no painel (plano, limite de corpo, memória e duração) antes de ligar `PORTARIA_IMG_TRATAR`.

#### R-19: Erro de gravação em disco engolido em `Sc_Ger_M_Arquivo` (Média, ERP)
- Com `ARQ_DOC_GRAVAEXTERNO = 'S'`, a escrita do arquivo por OLE fica num `catch` que não propaga: a linha em
  `Tc_Ger_Arquivo` é gravada sem o arquivo físico, e a foto "some" na leitura (`Sc_Ger_S_Arquivo` descarta
  sem aviso, R-17). Fonte: `referencias/02` §4.3 e §9. Fora do escopo da API.

## Dívidas técnicas

| Item | Situação | Sugestão |
|---|---|---|
| Testes | Nenhum | Testes de contrato por rota com banco falso (injetar o executor de procedure) |
| Duplicação | Handler + bloco de erro copiados 10× | Função `executaProc(pool, nome, params)` e middleware de erro único |
| Status HTTP | 203 auth, 404 tudo | 401/403, 400 validação, 404 não encontrado, 500 erro interno; mudar só com os apps preparados |
| Health check | Não verifica bancos | `/UptimeRobot` manter; criar `/health` que faz `select 1` em cada pool |
| Config | Porta e conexões fixas | `process.env` + `.env.example` (sem valores reais) |
| Dependências | express 4.17.1, mssql 6.2.0, nodemon/pm2 em `dependencies` | Atualizar com testes; mover nodemon para `devDependencies` |
| `engines` | Não declarado | Fixar a versão de Node usada no servidor |
| Logs | `console.log` de depuração | Logger com nível; remover logs de depuração de `NfControle`/`Portaria` |
| `.gitignore` | Só `node_modules/*` | Adicionar `.env`, `.work/`, logs |
| Fim de linha | Working tree em LF, git avisa conversão para CRLF | Definir `.gitattributes` (`* text=auto eol=lf`) antes de commitar a reformatação |
| README | Inexistente | Apontar para esta pasta |
