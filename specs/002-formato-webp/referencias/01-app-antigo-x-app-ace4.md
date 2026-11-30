# Portaria Royce: app antigo × app Ace4 (v2)

Levantamento por leitura de código em 2026-11-27. Nada foi executado contra banco ou API autenticada.
Marcações _(inferência)_ são deduções que precisam de confirmação.

## Projetos envolvidos

| Projeto | Pasta | Papel |
|---|---|---|
| App antigo (RoycePortaria 0.0.1, RN 0.73) | `Ace4\Projeto_App.Royce.Portaria` | App só de portaria |
| API antiga (Node/Express + `mssql`) | `Ace4\Projeto_Web.Royce.Api-Portaria`, branch `master` (`6674df1`) | Deploy em `projeto-web-royce-api-portaria.vercel.app` |
| App novo (Ace4App 0.4.2, RN 0.78) | `Ace4\Projeto_App.Ace4`, branch `main` | App multiempresa com login; portaria é um dos módulos |
| API nova | `https://api.app.v2.ace4.com.br` | Base fixa em `src/api.ts` do app novo. **Código não encontrado localmente** |

## URLs consumidas pelo app novo (`Projeto_App.Ace4`)

Levantado por busca de `http(s)://`, `axios.create`, `fetch(` e `baseURL` em `src/`, `App.tsx`, `index.js`,
`app.json`, `.github/` e `android/`. Não há variável de ambiente, `.env` nem troca de URL por build
(`build-dev`/`build-hml`/`build-pro` só mudam o tipo do pacote Android): **a URL é fixa no código**.

| URL | Onde | Para quê | Situação |
|---|---|---|---|
| `https://api.app.v2.ace4.com.br` | `src/api.ts:4` (`BASE_URL` do axios, `timeout: 20000`, `withCredentials: true`) | **API principal**: portaria e todos os outros módulos | Ativa |
| `https://experiences-utilize-compare-rand.trycloudflare.com` | `src/api.ts:3` | Túnel Cloudflare de desenvolvimento | Comentada |
| `http://api.app.ace4.com.br/Financeiro/titulos-em-aberto` | `src/pages/Financeiro/index.js:81` (`fetch` direto) | Títulos em aberto | Ativa. **Outra API (sem `v2`) e em HTTP sem TLS**; a chamada via `api` está comentada logo acima |
| `http://fotos.ace4.com.br/arquivo?` e `http://airo.ace4.com.br/arquivo?` | `src/pages/QRScanner/index.js:68-69` | Não são chamadas: o prefixo é removido do texto do QR Code para extrair `id`, `origem`, `id_arquivo`, `sigla` | Só parsing |
| Sentry `*.ingest.us.sentry.io` | `App.tsx:7` (`Sentry.init`) | Envio de erros/crashes | Ativa (DSN no código; não reproduzido aqui) |
| Loja (Play Store / App Store) | `src/pages/Home/index.tsx:102-112` (`react-native-version-check`) | Checa versão nova e abre a loja | Ativa (URL obtida pela lib) |

Os outros `fetch` não são rede de API: `CarregarFoto` lê uma `uri` local da foto para base64 e o `fetch()` do
`Login` é o `NetInfo.fetch()` (estado da conexão).

### Rotas usadas na API v2 por módulo

Portaria (detalhada abaixo) e, pelo prefixo das chamadas `api.get/post` em uma linha (contagem aproximada;
chamadas quebradas em várias linhas não entram):

`separacao-lote`, `conferencia`, `conferencia-royce`, `analise-de-vendas`, `analise-de-credito`,
`analise-de-recebimento`, `analise-de-ordem-de-compra`, `ReposicaoProduto`, `Qualidade`,
`transferencia-almox-produtos`, `armazenar-produtos`, `corte-separacao`, `nf`, `Arquivos`, `Apontamento`,
`Financeiro`, `Login/RegistrarDispositivo` (`padrao.js`).

Todas as chamadas da `api` levam os headers de `padrao.Headers()`: `Authorization: Bearer <JWT assinado no app>`,
`x-user-id`, `x-sigla-emp`, `x-empresa`, `x-page`, `x-limit`.

### Confirmação de que a API antiga é a da Vercel

- As rotas de `src/routes.js` (master) batem 1:1 com as chamadas do app antigo.
- Produção responde como o código: `GET /UptimeRobot` → `200 {"msg":"ok"}`; `GET /PedirDocumento` sem
  header → `203 {"success":false,"message":"Requisição não permitida!"}` (status e texto de
  `padrao.ValidaRequisicao`); headers `Server: Vercel`, `X-Powered-By: Express`.
- Não confirmado: qual commit está em produção (sem `vercel.json`/`.vercel` no repo; ver no painel).

## Telas de portaria

| Tela | App antigo | App novo |
|---|---|---|
| Entrada | `src/pages/Entrada/index.js` | `src/pages/Entrada/index.tsx` (menu "Portaria - Entrada", `telas.js`) |
| Complementar dados | `src/pages/Portaria/index.js` | `src/pages/Portaria/index.tsx` (rota `HomePortaria`) |
| Câmera (foto do documento) | `src/pages/camera/index.js` | `src/pages/camera/index.tsx` + `componentes/CameraLeitor` |
| Saída | `src/pages/Saida/index.js` | `src/pages/Saida/index.js` (rota `SaidaPortaria`) |
| Leitura de crachá | `src/pages/scan/index.js` | `src/pages/scan/index.js` (rota `scan`) |

Histórico das telas no app novo: criadas em 2025-07 (`4d941b6`), última mudança em 2026-08 (`41ae486`,
atualização de RN; antes, migração para TypeScript).

## Fluxo da foto do documento

1. Entrada: consulta se o documento já existe.
   - Existe: mostra a foto (servida pela API) e segue para Complementar dados.
   - Não existe: abre a Câmera com o `Documento`.
2. Câmera: captura, converte para base64 e envia em JSON (não é multipart).
3. Sucesso (HTTP 200): navega para Complementar dados.

| | App antigo | App novo |
|---|---|---|
| Lib de câmera | `react-native-camera` | `react-native-camera-kit` |
| Tratamento | `takePictureAsync({ quality: 0.5, base64: true, fixOrientation: true })` | `capture()` → `ImageResizer.createResizedImage(uri, 1200, 1200, "JPEG", 90)` → `readFile(..., "base64")` |
| Formato enviado | JPEG | **Sempre JPEG** (forçado no resize) |
| Rota | `POST /InserirDocumento/` | `POST /Portaria/InserirDocumento/` |
| Corpo | `Documento`, `Arquivo_64`, `TpOperacao: 'I'`, `Id_Arquivo: 0`, `Id_TpArquivo: '6'`, `Descricao: '<Documento>.jpg'`, `TpArq: 'jpg'` | **Idêntico** |
| Exibição | `<Image uri=".../Documento?Documento=...&Authorization=<token-dos-apps>">` | `FastImage` em `/Portaria/FotoDocumento?documento=...` com headers de autenticação |

## Como o app de portaria faz os uploads (e onde entram Airo e Ace4Storage)

### Resumo

Existem **três caminhos** de upload de imagem/arquivo envolvidos. Pelo código lido em 2026-11-27, **as telas de
portaria usam só o caminho 1**. Os caminhos 2 e 3 são páginas web abertas por QR Code gerado no ERP ACE4.

| # | Caminho | Quem chama | Transporte | Grava com |
|---|---|---|---|---|
| 1 | API da portaria (Vercel no app antigo; `api.app.v2.ace4.com.br` no novo) | Tela **Câmera** da portaria | JSON com a foto em base64 | `Sc_Ger_M_PortariaArquivo` → `Sc_Ger_M_Arquivo` + `Tc_Ger_Portaria_Doc` |
| 2 | **Legado Airo** (`Projeto_Web.Airo.Apontamento`, página `Arquivo`) | Navegador do celular, a partir do QR Code do ERP (link `sigla` + `c`) | `multipart/form-data` | `SC_Ger_M_NovoLanc 110` + `Sc_Srv_M_Arquivo` |
| 3 | **Ace4Storage** (`Ace4.Arquivos.Web`, `storage.ace4.com.br/arquivo`) | Navegador do celular, a partir do QR Code novo do ERP (link `IdQrCode` + `NomeDB`) | `multipart/form-data` + `fetch` JSON | `Sc_Vrs_S_EnderecoSecao` (central) + `Sc_Tmp_M_Arquivo_QrCode` → `Sc_Ger_M_Arquivo_Processa` |

O app novo também tem um caminho genérico por QR Code, **fora das telas de portaria**: menu `QRScanner` → tela
`CarregarFoto` → `POST /Arquivos/Enviar-foto` na API v2 (detalhe abaixo). Ele lê o mesmo QR Code do link do
Airo e faz o papel da página do Airo dentro do app.

> **Divergência a confirmar.** A informação passada é que a API de imagens e arquivos da portaria é hoje o
> `Projeto_Web.Airo.Apontamento`. O código não mostra isso: nenhuma tela de portaria chama o Airo ou o
> Storage, e o `Web.config` versionado do Airo só cadastra siglas `AIRO_*` (`AIRO_FAB`, `AIRO_MAZ`,
> `AIRO_ARU`, `AIRO_VIL`, `AIRO_HEF`, `AIRO_JUR`, `AIRO_MAR`, `AIRO_PAC`, `AIRO_RET`). Não há Royce nem
> `Mandrape_Pro`, então um link da Royce cairia no redirect para `Home`. Hipóteses: (a) o ERP gera, na tela de
> portaria, um QR Code para a página do Airo e o porteiro envia por ela; (b) o `Web.config` de produção tem
> siglas que não estão no git; (c) a API v2 repassa o upload para o Airo. Para fechar a questão: ver a tela de
> portaria do ERP e o código/configuração de produção do Airo e da v2.

### Caminho 1: tela Câmera da portaria (o que o app faz hoje)

| | App antigo | App novo |
|---|---|---|
| Método e rota | `POST https://projeto-web-royce-api-portaria.vercel.app/InserirDocumento/` | `POST https://api.app.v2.ace4.com.br/Portaria/InserirDocumento/` |
| Headers | `authorization: <token-dos-apps>` | `Authorization: Bearer <JWT>`, `x-user-id`, `x-sigla-emp`, `x-empresa`, `x-page`, `x-limit` |
| Corpo (JSON) | `Documento`, `Arquivo_64` (base64), `TpOperacao: "I"`, `Id_Arquivo: 0`, `Id_TpArquivo: "6"`, `Descricao: "<Documento>.jpg"`, `TpArq: "jpg"` | idêntico |
| Imagem | `react-native-camera`, qualidade 0.5 | `react-native-camera-kit` + `ImageResizer` 1200×1200 JPEG 90 |
| Formato | sempre JPEG | sempre JPEG |
| Leitura da foto | `GET /Documento?Documento=&Authorization=<token-dos-apps>` | `GET /Portaria/FotoDocumento?documento=` (headers via FastImage) |
| Backend | `Documento.js` → `IncluiDoc` → `Buffer.from(base64)` → `Sc_Ger_M_PortariaArquivo` (`V_Conteudo` como `sql.Image`) | não visto _(inferência: mesma procedure)_ |
| Resposta | 200 com corpo vazio; erro 404 `{ Mensagem }` | 200; erro com `mensagem` |

### Caminho genérico do app novo: `QRScanner` → `CarregarFoto` (fora da portaria)

- `src/pages/QRScanner/index.js`: lê o QR Code do ERP, remove o prefixo `http://fotos.ace4.com.br/arquivo?` ou
  `http://airo.ace4.com.br/arquivo?` e extrai `id`, `origem`, `id_arquivo` e `sigla`. São os mesmos parâmetros
  do link do Airo.
- `src/pages/CarregarFoto/index.js`: tira uma ou várias fotos (`quality: 0.2`), reduz cada uma até cerca de
  150 KB (`reduzirImagemAte150KB`) e envia todas numa chamada só:

```
POST https://api.app.v2.ace4.com.br/Arquivos/Enviar-foto
Authorization: Bearer <JWT>, x-user-id, x-sigla-emp, x-empresa
[ { "Id": "<id>", "Origem": "<origem>", "Id_Arquivo": "<id_arquivo>", "TipoArquivo": "jpg", "Conteudo": "<data URL base64>" }, ... ]
```

- Usa a empresa do usuário logado (`x-sigla-emp`), não a `sigla` do QR Code.
- Erro: mostra `erro.response.data.mensagem`, que quebra sem rede (`response` indefinido).
- _(Inferência)_ Pelos campos `Origem`, `Id`, `Id_Arquivo` e `TipoArquivo`, a v2 deve chamar `Sc_Srv_M_Arquivo`, como o Airo. Não verificado.

### Caminho 2: legado Airo (`Projeto_Web.Airo.Apontamento`)

- Repositório `github.com/ace4-tech/Projeto_Web.Airo.Apontamento`, branch `master` (último commit `39a4cb6`, 2024-04-26). Há também a branch `origin/docs/ai-ready` (2026-10-29), só de documentação.
- ASP.NET MVC 5 (.NET Framework 4.8) no IIS. Rota padrão `{controller}/{action}/{id}`. Domínios vistos no app: `airo.ace4.com.br` e `fotos.ace4.com.br`.
- O site também faz apontamento de produção. O upload é só o `ArquivoController`, marcado `[AcessoNaoAutenticado]`.

| Método e rota | Action | Entrada | O que faz | Retorno |
|---|---|---|---|---|
| `GET /arquivo?id=&id_arquivo=&sigla=&Origem=&c=` | `ArquivoController.Index` | query string | Valida: `sigla` preenchida; `c == SHA1(dia+mês+ano)`, com a data do servidor e sem zero à esquerda (`FuncoesCriptografia.Gerar`); sigla existe no `Web.config` (`FuncoesDB.Cliente`) | View `Arquivo/Index` (formulário) ou redirect para `Home/Index` |
| `POST /Arquivo/SubirArquivo` | `ArquivoController.SubirArquivo` | `multipart/form-data`: campos ocultos `id`, `sigla`, `id_arquivo`, `Origem` e o arquivo no campo `arquivo` (`Request.Files[0]`) | Lê bytes e extensão (`FuncoesImportacao`); se `id_arquivo` ≤ 0, gera um Id com `SC_Ger_M_NovoLanc 110`; grava com `Sc_Srv_M_Arquivo`; `TempData["ArquivoEnviado"]` impede reenviar o mesmo `id_arquivo` na sessão | Redirect para `Index` com nova chave `c` e mensagem em `TempData` |

Procedures, executadas no banco da sigla, com a conexão `StringConexao-<sigla>` do `Web.config`:

| Procedure | Parâmetros |
|---|---|
| `SC_Ger_M_NovoLanc` | `@nTipo int` (110 = Id de arquivo), `@nRetorno int output` |
| `Sc_Srv_M_Arquivo` | `@V_Origem int`, `@V_Id varchar` (ex.: nº da OP ou documento), `@V_Id_Arquivo int`, `@V_TpArq` (extensão minúscula sem ponto, tirada do nome do arquivo), `@V_Conteudo` (bytes) |

Características e riscos (da leitura e da `docs/problemas-conhecidos.md` da branch `docs/ai-ready`):
- Grava o arquivo como veio: sem conversão, sem redimensionar, sem limite de tamanho próprio e sem checar o conteúdo. Aceita qualquer extensão, WebP inclusive, mas não gera WebP.
- A chave `c` é o SHA1 da data, sem segredo: qualquer um gera um link válido (S4).
- `SubirArquivo` não revalida `c` nem a sigla: dá para subir arquivo anônimo em qualquer planta cadastrada (S5).
- Sem `[HttpPost]` nem anti-forgery: CSRF, e a gravação aceita GET (S6).
- Connection strings reais versionadas no `Web.config` (S1).
- A spec do Storage cita um "desvio `idqrcode`" no `ArquivoController` do Airo, mas **ele não existe em nenhuma branch do git** local. Se existe, está só no servidor.

### Caminho 3: Ace4Storage (`Ace4.Arquivos.Web`)

- Repositório `github.com/ace4-tech/Projeto_Web.Ace4.Storage`. A `main` (`41e7a2b`, 2026-11-26) já tem as features 001 (conversão para WebP), 002 (página dinâmica por QR Code) e 003 (alinhamento com o `TArquivo` do ERP: prévia, giro e recorte).
- ASP.NET MVC (.NET Framework 4.8, IIS 64 bits, 1 processo de trabalho) em `https://storage.ace4.com.br`. Usa SkiaSharp e Magick.NET.
- Substitui o Airo **para os QR Codes novos**. O link antigo (`sigla` + `c`) continua no Airo.
- Não tem Session, cookie nem login. Funciona para qualquer banco ativo no cadastro central, sem mexer no `Web.config`.

Link gerado pela `Sc_Tmp_I_Arquivo_QrCode` do banco do cliente:

```
https://storage.ace4.com.br/arquivo?IdQrCode=<GUID>&NomeDB=<Base64>&TpArquivo=<título>&TpArqAceito=jpg,jpeg,png,webp,pdf&ConverteWebp=S&QualidadeMin=70&QualidadeMax=80&TamMaxKB=350&DimMinReducao=600&DimMax=2000
```

Rotas (`Global.asax.cs`, todas no `UploadController`). Cada `POST` reenvia os parâmetros do link:

| Método e rota | Action | Entrada | Faz | Resposta |
|---|---|---|---|---|
| `GET /arquivo` (e `/`) | `Index` | parâmetros do link | Valida o link e monta a tela (título, formatos aceitos, botões Tirar foto, Galeria e Arquivo, cor por ambiente) | HTML, ou tela `LinkInvalido` |
| `POST /arquivo/previa` | `Previa` | `multipart`: parâmetros do link e o arquivo em `camera`, `galeria` ou `arquivo` | Valida (até 30 MB, extensão, formato real, 100 MP). Não imagem: grava na hora. Imagem: trata e guarda a prévia em memória (token de 128 bits, 30 min) | 200 `{ ok, token, versao, original, tratada, bloqueada, dataImagem }`, 200 `{ ok, concluido }`, 422 ou 400 |
| `POST /arquivo/ajustar` | `Ajustar` | link, `token`, `giro` (0/90/180/270), `recorte` (`x;y;l;a`) | Refaz a tratada a partir da original | 200 com a prévia, 400 ou 410 |
| `POST /arquivo/imagem` | `ImagemPrevia` | link, `token`, `qual` (`original` ou `tratada`) | Bytes da miniatura ou da imagem que será gravada | imagem, ou 204 se bloqueada |
| `POST /arquivo/salvar` | `Salvar` | link, `token`, `versao` | Grava uma única vez; um segundo toque devolve a mesma conclusão | 200 `{ ok, concluido }`, 409, 410 ou 422 |
| `POST /arquivo/descartar` | `Descartar` | link, `token` | Apaga a prévia (Escolher outra, `pagehide`) | 204 |
| `POST /arquivo/enviar` | `Enviar` | `multipart` | Rota antiga sem prévia: só para o que não é imagem | redirect |
| `GET /arquivo/concluido?tipo=&ambiente=` | `Concluido` | query | Tela "<tipo> enviado" | HTML |

Respostas JSON com `Cache-Control: no-store`. Erros: 400 link inválido, 410 prévia expirada, 422 recusa, 500 erro técnico.

Procedures:

| Procedure | Banco | Parâmetros |
|---|---|---|
| `Sc_Vrs_S_EnderecoSecao` | central (`Ace4_Sis_Pro`) | `@V_NomeDB varchar(100)`, `@V_Servidor output`, `@V_Porta output`, `@V_MsgErro varchar(max) output` (decide por `@V_MsgErro`, não pelo `return`) |
| `Sc_Tmp_M_Arquivo_QrCode` | cliente | `@Id_QrCode varchar(36)`, `@V_Descricao varchar(100)`, `@V_TpArq varchar(5)` (`jpg`, `png`, `webp`...), `@V_Conteudo image`, `@V_Tamanho int`, `@V_Altura int`, `@V_Largura int`, `@V_Dt_Imagem datetime`, `@V_Lat numeric(9,6)`, `@V_Lng numeric(9,6)` (os seis últimos com padrão `null`) |

- `Sc_Tmp_M_Arquivo_QrCode` busca a chave em `Tc_Tmp_Arquivo_QrCode` (que traz `Id_TpArquivo`, `StoredProcName` e `Id_Chave1` a `Id_Chave5`), grava por `Sc_Ger_M_Arquivo_Processa` e apaga a linha. Isso faz o controle de uso único. Erros vêm por `raiserror` 50000, severidade 11.
- Tratamento de imagem igual ao `ImgAdequarAoPadrao` do ERP:
  - lê data e GPS do EXIF;
  - corrige a orientação;
  - limita o maior lado a `DimMax`;
  - testa a qualidade de `QualidadeMax` até `QualidadeMin`, de 5 em 5, até caber em `TamMaxKB`, e reduz 15% por rodada até o piso `DimMinReducao`;
  - **converte para WebP quando `ConverteWebp=S` e fica menor**;
  - HEIC, AVIF e TIFF viram JPG (ou PNG, se tiver transparência); GIF e BMP viram PNG.
- Segurança: o link não tem assinatura (a proteção é o GUID imprevisível mais a proc); mensagens técnicas não aparecem na tela; a prévia só é acessível com token e link iguais. Pendentes: possível esgotamento da memória de prévias com GUIDs inventados, e `Encrypt` na conexão com os clientes.

### Comparação para a portaria

| | Caminho 1 (portaria, hoje) | Airo (legado) | Ace4Storage |
|---|---|---|---|
| Entrada | app (base64 em JSON) | navegador (multipart) | navegador (multipart + fetch) |
| Identificação do registro | `Documento` no corpo | `id` + `Origem` + `id_arquivo` no link | `IdQrCode` → `Tc_Tmp_Arquivo_QrCode` (rotina e chaves) |
| Escolha do banco | conexão fixa da API (Vercel) ou `x-sigla-emp` (v2) | `sigla` → `Web.config` | `NomeDB` → cadastro central |
| Autenticação | segredo fixo ou JWT com segredo no app | SHA1 da data (previsível) | GUID de uso único |
| Tratamento de imagem | app redimensiona para JPEG | nenhum | padrão do ERP, prévia, giro, recorte |
| WebP | não envia | grava se vier `.webp`; não converte | aceita e converte quando fica menor |
| Uso único / duplicidade | nenhum (R-12) | só `TempData` por sessão | apaga a chave após gravar; Salvar idempotente |
| Tabela de vínculo | `Tc_Ger_Portaria_Doc` | definida pela `Sc_Srv_M_Arquivo` (não vista) | `Sc_Ger_M_Arquivo_Processa` pela rotina da chave |

Para a portaria passar a usar o Storage, seria preciso, no mínimo:
1. Gerar uma linha em `Tc_Tmp_Arquivo_QrCode` para o documento, com a rotina da portaria e `Id_TpArquivo` 6.
2. Ter em `Sc_Ger_M_Arquivo_Processa` um vínculo equivalente a `Tc_Ger_Portaria_Doc`.
3. Abrir o link no app (WebView ou navegador) em vez de mandar base64.

Isso é uma inferência pela leitura e depende das procedures do ERP.

## Todas as chamadas de API

| Uso | App antigo (Vercel) | App novo (v2) |
|---|---|---|
| Documento existe? | `GET /PedirDocumento?Documento=` | `GET /Portaria/PedirDocumento?documento=` |
| Foto do documento | `GET /Documento?Documento=&Authorization=<token-dos-apps>` | `GET /Portaria/FotoDocumento?documento=` |
| Dados do documento | `GET /DadosDoc?Documento=` (array, PascalCase) | `GET /Portaria/DadosDoc?documento=` (objeto, camelCase) |
| Upload da foto | `POST /InserirDocumento/` | `POST /Portaria/InserirDocumento/` |
| Registrar entrada/saída | `POST /Portaria` (`Flg_Tipo` `E`/`S`) | `POST /Portaria` (mesmo corpo) |
| Saída pelo crachá | `GET /Saida?Cracha=` | `GET /Saida?Cracha=` (sem prefixo `/Portaria/`) |

### Autenticação

| App antigo | App novo |
|---|---|
| Header fixo `authorization: <token-dos-apps>` (e query string na foto) | JWT HS256 assinado **no app** com segredo fixo no código (`padrao.js`) + `x-user-id`, `x-sigla-emp`, `x-empresa` do usuário logado |

## Banco de dados

- Os apps **não acessam banco diretamente**; tudo passa pela API.
- API antiga: `mssql` direto no SQL Server do ERP (banco `manbrape_pro`), uma procedure por rota.
  Credenciais em texto puro no código (tratar como comprometidas).
- Upload → `Sc_Ger_M_PortariaArquivo`:
  - normaliza `Descricao` (tira `/` e a extensão) e `TpArq` (maiúsculas, sem ponto);
  - `I`: gera Id (`SC_Ger_M_NovoLanc 110`), grava o arquivo (`Sc_Ger_M_Arquivo`) e o vínculo
    (`Tc_Ger_Portaria_Doc`);
  - `D`: apaga só os vínculos do documento.
  - Análise completa: `Projeto_Web.Royce.Api-Portaria\.claude\project\07-procedures.md`.
- API nova: _(inferência)_ como o corpo do upload é idêntico, deve chamar a mesma procedure. Não verificado.

## Pontos de atenção

### Na procedure (valem para os dois apps)
- Inclusão sem transação: falha no vínculo deixa arquivo órfão.
- Sem proteção contra duplicidade: cada envio cria mais um arquivo e vínculo para o mesmo documento.
- `D` não apaga o arquivo.
- `@V_Documento char(14)` trunca documentos maiores sem erro.

### App antigo
- Erro de rede no upload: `error.response.data` com `response` indefinido quebra o `catch`; o loader pode
  ficar preso _(não reproduzido)_.
- Sem bloqueio de duplo toque na câmera.
- `this.AtualizarLoading` dentro de componente funcional na Saída.

### App novo
- `Saida` chama `GET /Saida?Cracha=` sem o prefixo `/Portaria/` usado no resto: possível rota errada
  _(confirmar na v2)_.
- Navegação: Saída navega para `"Scan"` mas a rota é `"scan"`; o scan navega para `"Saida"` mas a rota é
  `"SaidaPortaria"`. A leitura de crachá na saída provavelmente não chega à tela certa _(não reproduzido)_.
- Sem bloqueio de duplo toque em `CameraLeitor.tiraFoto`; captura com `base64: true` desnecessário (o
  base64 é relido do arquivo redimensionado).
- Segredo do JWT fixo no app; os headers de empresa/usuário vêm do cliente.

### API antiga
- Autenticação por segredo fixo e público; foto acessível por número do documento (IDOR / LGPD).
- `GET /Documento` com autorização inválida tenta responder duas vezes (`ERR_HTTP_HEADERS_SENT`).

## Suporte a WebP no app novo (portaria)

| Parte | Suporta WebP? | Por quê |
|---|---|---|
| Envio (Câmera) | **Não** | O resize força `"JPEG"` e o corpo manda `TpArq: "jpg"` e `Descricao: "<doc>.jpg"` fixos. Não há galeria/seletor de arquivo na portaria |
| Exibição (Entrada) | Provavelmente sim _(não testado)_ | `@d11/react-native-fast-image` decodifica WebP; a exibição depende do que `/Portaria/FotoDocumento` devolver |
| Procedure | Aceitaria | `TpArq varchar(5)` comporta `WEBP`; a regra de extensão removeria `.webp` |

Não há nenhuma ocorrência de "webp" no código do `Projeto_App.Ace4`, e o working tree está limpo.
O trabalho recente com WebP está no projeto **`Ace4.Arquivos.Web`** (upload pelo celular via QR Code ×
ERP `TArquivo`, commits de 2026-11-26), que não toca nas tabelas/procedures de portaria.

## Pendências

- Confirmar como a portaria da Royce usa o Airo hoje: QR Code gerado na tela de portaria do ERP? Siglas da
  Royce no `Web.config` de produção do Airo? Repasse feito pela API v2?
- Confirmar se o desvio `idqrcode` no `ArquivoController` do Airo existe só no servidor (não está no git).
- Definições de `Sc_Srv_M_Arquivo`, `Sc_Tmp_M_Arquivo_QrCode` e `Sc_Ger_M_Arquivo_Processa`, para comparar os
  vínculos com `Tc_Ger_Portaria_Doc`.
- O que a v2 faz em `POST /Arquivos/Enviar-foto` e em `POST /Portaria/InserirDocumento/`.

- Código da API v2 (`api.app.v2.ace4.com.br`) para confirmar procedure, rota `/Saida` e content-type da foto.
- Commit em produção na Vercel.
- `Financeiro` do app novo chama `http://api.app.ace4.com.br` (sem `v2`, sem TLS): confirmar se é intencional
  e se essa API ainda existe; tokens e dados financeiros trafegam em claro.
- Definições de `Sc_Ger_M_Arquivo`, `SC_Ger_M_NovoLanc` e procedures de leitura.
