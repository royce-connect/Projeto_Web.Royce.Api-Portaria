# Feature Specification: Reescrita da Royce Portaria API (Bun + Elysia)

**Feature Branch**: `refactoring`

**Created**: 2026-11-25

**Status**: Draft (aguardando ordem do usuário para implementação)

**Input**: User description: "Modernizar o projeto reescrevendo-o em Bun JS com o framework Elysia JS.
Tudo muito tipado, com bom design de software, testes unitários, de integração, e2e e de regressão para
os erros encontrados no caminho. A regra dos testes é a mais importante. Acesso a banco (select, insert,
update, delete) nunca é executado pelo agente; o que precisar ser validado no banco é documentado em
`.claude/db/docs`."

**Contexto de origem**: levantamento do legado em `.claude/project/` (endpoints, bancos, riscos R-01…R-09).

## Visão do problema

A API atual (Node + Express, ~600 linhas) atende os aplicativos de campo do cliente Royce (portaria,
apontamento de embarque por nota fiscal e separação de pedidos). Funciona, mas não tem nenhum teste, tem
credenciais de produção no código, autenticação frágil, respostas de erro inconsistentes e defeitos que
aparecem sob concorrência ou entradas incompletas. A reescrita precisa **manter os aplicativos em campo
funcionando sem atualização** e eliminar esses defeitos, com cada um provado por teste.

## User Scenarios & Testing *(mandatory)*

Atores:
- **Porteiro** (app de portaria): registra entradas/saídas, fotografa e consulta documentos.
- **Conferente de expedição** (app coletor): lê a nota fiscal para apontar o embarque (Royce e DS Plastic).
- **Separador** (app de separação): consulta pedidos e itens a separar.
- **Operação/TI Ace4**: implanta, monitora e diagnostica a API.

### User Story 1: Registro de portaria e saída por crachá (Priority: P1) 🎯 MVP

O porteiro registra um evento de portaria (veículo, placa, condutor, empresa, documento, crachá, tipo e
origem, com horário) e, na saída, consulta os dados do visitante pelo crachá.

**Why this priority**: é o fluxo operacional diário mais crítico (controle de acesso físico) e o que nomeia o
sistema. Sozinho, já permite substituir parte do legado.

**Independent Test**: com o gateway de procedures falso, enviar um evento completo e conferir que a procedure
de inclusão recebeu exatamente os parâmetros esperados (incluindo o horário normalizado) e que a resposta é
o resultado devolvido; consultar a saída por crachá e conferir o resultado.

**Acceptance Scenarios**:

1. **Given** um app autenticado, **When** envia um evento com `Id_Horario = "2024-01-24T9:05:00"`,
   **Then** a procedure de inclusão recebe `"2024-01-24T09:05:00"` e o app recebe o resultado da procedure.
2. **Given** um app autenticado, **When** envia `Id_Horario = "2024-01-24T09:05:00"`, **Then** o valor
   segue inalterado.
3. **Given** um app autenticado, **When** envia um evento **sem** `Id_Horario`, **Then** recebe erro com
   mensagem legível dizendo que `Id_Horario` é obrigatório (o legado devolvia `{"Mensagem":{}}`) e
   nenhuma procedure é chamada.
4. **Given** um app autenticado, **When** consulta a saída com `Cracha=123`, **Then** recebe o resultado da
   procedure de saída para esse crachá.
5. **Given** uma chamada sem o header de autorização ou com valor errado, **When** chega em qualquer rota
   protegida, **Then** recebe a recusa no formato do legado e nenhuma procedure é chamada.
6. **Given** a procedure devolve erro de negócio (ex.: crachá inexistente), **When** a resposta volta,
   **Then** o app recebe a mensagem do erro em `Mensagem` como texto.

---

### User Story 2: Documentos da portaria (consulta, imagem e inclusão) (Priority: P1)

O porteiro consulta os dados de um documento, visualiza a foto do documento (inclusive via componente de
imagem que só aceita URL) e grava ou altera o arquivo do documento enviando a imagem em base64.

**Why this priority**: faz parte do mesmo fluxo de portaria e concentra os defeitos mais graves do legado
(resposta dupla, imagem com tipo fixo, base64 corrompido gravado sem aviso) e o dado mais sensível (foto de
documento pessoal).

**Independent Test**: com o gateway falso devolvendo uma linha com conteúdo binário conhecido, pedir a
imagem e conferir bytes e tipo; enviar um arquivo base64 e conferir os bytes recebidos pela procedure.

**Acceptance Scenarios**:

1. **Given** um documento com foto JPEG, **When** o app pede a imagem com a autorização na URL, **Then**
   recebe os bytes exatos com tipo de imagem JPEG.
2. **Given** um documento com arquivo PNG, **When** pede a imagem, **Then** recebe tipo PNG (o legado
   sempre dizia JPEG).
3. **Given** um documento inexistente, **When** pede a imagem, **Then** recebe erro "documento não
   encontrado" em uma única resposta.
4. **Given** autorização errada na URL, **When** pede a imagem, **Then** recebe **uma única** resposta de
   recusa e o banco não é consultado (o legado consultava e tentava responder duas vezes).
5. **Given** um app autenticado, **When** consulta os dados do documento ou o documento de entrada,
   **Then** recebe o resultado no mesmo formato do legado, inclusive o campo binário serializado como o
   legado serializava.
6. **Given** um arquivo base64 válido, **When** o app inclui o documento, **Then** a procedure recebe
   exatamente os bytes decodificados.
7. **Given** um base64 corrompido, **When** o app inclui o documento, **Then** recebe erro "Arquivo_64
   inválido" e nada é gravado (o legado gravava lixo sem avisar).
8. **Given** `Arquivo_64` vazio ou ausente, **When** inclui, **Then** a procedure recebe conteúdo nulo
   (comportamento do legado, usado para operações sem arquivo).
9. **Given** um corpo maior que o limite (20 MB), **When** envia, **Then** recebe erro de tamanho em JSON.

---

### User Story 3: Apontamento de embarque por nota fiscal (Royce e DS Plastic) (Priority: P2)

O conferente lê a chave ou o código de barras da nota fiscal e o sistema aponta o embarque no banco da
empresa correspondente.

**Why this priority**: fluxo de expedição com volume alto, mas isolado e simples; depende só da fundação.

**Independent Test**: com o gateway falso, enviar `Num_Nota` em cada rota e conferir que a procedure
certa do banco certo recebeu o valor.

**Acceptance Scenarios**:

1. **Given** um app autenticado, **When** envia `Num_Nota` para o apontamento Royce, **Then** a procedure
   de apontamento do banco Royce recebe o valor e o app recebe o resultado.
2. **Given** o mesmo para DS Plastic, **Then** a procedure de código de barras do banco DS recebe o valor.
3. **Given** chamadas simultâneas às duas rotas, **When** executadas, **Then** cada uma usa somente o seu
   banco e nenhuma falha por causa da outra.
4. **Given** a procedure devolve erro, **Then** o app recebe a mensagem do erro como texto.

---

### User Story 4: Separação de pedidos (Priority: P2)

O separador lista pedidos por código e abre os itens de um pedido.

**Why this priority**: app separado, consultas apenas; baixo risco.

**Independent Test**: gateway falso devolvendo listas conhecidas; conferir conversão numérica dos
parâmetros e o resultado.

**Acceptance Scenarios**:

1. **Given** um app autenticado, **When** pede pedidos com `Codigo=10`, **Then** a procedure de pedidos
   recebe o inteiro 10 e o app recebe a lista.
2. **Given** `Pedido=55`, **When** pede itens, **Then** a procedure de itens recebe 55.
3. **Given** `Codigo=abc`, **When** pede, **Then** recebe erro "Codigo deve ser um número inteiro" e
   nenhuma procedure é chamada.
4. **Given** `Codigo` ausente, **When** pede, **Then** a procedure recebe nulo (comportamento do legado).

---

### User Story 5: Operação segura e observável (Priority: P3)

A equipe da Ace4 implanta a nova API ao lado da antiga, monitora sua saúde e diagnostica falhas sem
expor segredos, e o agente de IA trabalha sem nunca tocar os bancos.

**Why this priority**: necessária para o corte em produção, mas não muda o fluxo dos apps.

**Independent Test**: subir o processo com configuração de teste e conferir health, readiness, logs
estruturados, recusa de configuração inválida e recusa de banco real sem liberação explícita.

**Acceptance Scenarios**:

1. **Given** a API rodando, **When** o monitor chama o health check legado, **Then** recebe
   `{"msg":"ok"}` sem autenticação.
2. **Given** um banco inacessível, **When** a operação chama o readiness, **Then** ele indica qual banco
   está indisponível, sem revelar host ou credencial.
3. **Given** uma variável de configuração obrigatória ausente, **When** a API inicia, **Then** ela não
   sobe e diz qual variável falta, sem imprimir valores.
4. **Given** ambiente sem liberação explícita de banco real, **When** a API inicia, **Then** ela se recusa a
   conectar nos bancos reais.
5. **Given** qualquer requisição, **When** processada, **Then** gera um log estruturado com identificador
   da requisição, rota, status, duração e procedure, sem dados de documento ou imagem.
6. **Given** uma falha inesperada (erro de programação ou de conexão), **When** acontece, **Then** o app
   recebe uma resposta em até o tempo limite configurado e o processo continua de pé.

---

### Edge Cases

Técnicas aplicadas: partição de equivalência, valor-limite, tabela de decisão (autorização × modo de
compatibilidade), transição de estado (concorrência, repetição), entradas hostis.

- **Autorização**: header ausente; valor vazio; `royceapp` (caixa diferente: recusar, como o legado);
  valor com espaço; header repetido; na imagem, autorização no header em vez da URL.
- **Rotas**: caixa diferente (`/portaria`, `/DOCUMENTO`) e barra final (`/Portaria/`) são aceitas pelo
  legado e MUST continuar aceitas; rota inexistente devolve erro sem página HTML.
- **Corpo**: JSON malformado; `Content-Type` ausente (legado tratava como corpo vazio); corpo vazio;
  campos com tipo errado (número em campo texto e vice-versa); campos extras (ignorados).
- **Texto hostil**: acentos, apóstrofo (`D'Ávila`), emoji, CRLF, strings enormes em campos texto;
  injeção SQL em texto (precisa chegar como parâmetro, nunca como SQL concatenado).
- **Números**: `0`, negativo, `2147483647`, `2147483648` (overflow de inteiro), decimal `1.5`, `1,5`
  (locale pt-BR), notação `1e3`, string vazia.
- **Horário**: sem `:`; só data; hora `0:00`; já com zero; `T` ausente; fuso no final (`Z`, `-03:00`),
  horário de verão; o valor segue como texto, sem conversão de fuso.
- **Base64**: vazio, com prefixo `data:image/jpeg;base64,`, com quebras de linha, com padding faltando,
  caracteres inválidos, tamanho exatamente no limite e limite + 1 byte.
- **Query repetida**: `?Documento=a&Documento=b`.
- **Resultado da procedure**: zero linhas, várias linhas, vários result sets (só o primeiro volta), coluna
  binária, datas, decimais, nulos.
- **Concorrência**: 50 requisições simultâneas misturando os quatro bancos; uma procedure lenta não pode
  bloquear rotas de outro banco; requisição cancelada pelo cliente no meio.
- **Falhas de infraestrutura**: banco fora no boot; banco cai durante a requisição; timeout de procedure;
  erro de conexão sem detalhes (`originalError` sem `info`, que derrubava o legado).

## Requirements *(mandatory)*

### Functional Requirements

**Compatibilidade (contrato com os apps em campo)**

- **FR-001**: O sistema MUST expor as mesmas 11 rotas do legado, com os mesmos métodos, nomes de
  parâmetros e campos (catálogo em `contracts/`).
- **FR-002**: O sistema MUST aceitar as rotas sem diferenciar maiúsculas/minúsculas e com ou sem barra
  final, como o legado.
- **FR-003**: Respostas de sucesso MUST ser o primeiro conjunto de linhas da procedure, como lista, no
  mesmo formato de serialização do legado (datas, binários, decimais, nulos).
- **FR-004**: No modo compatível (padrão), recusa de autenticação MUST responder com o mesmo status e
  corpo do legado; erros MUST responder com o mesmo status do legado e `{ "Mensagem": <texto> }`.
- **FR-005**: O sistema MUST oferecer um modo estrito, desligado por padrão, com status HTTP semânticos
  (recusa de autenticação, validação, não encontrado, falha de banco, falha interna); os dois modos MUST
  ser cobertos por testes.
- **FR-006**: O sistema MUST NOT rejeitar uma entrada que o legado aceitava e processava corretamente;
  campos ausentes que o legado enviava como nulo continuam nulos.

**Autenticação e segurança**

- **FR-007**: Rotas protegidas MUST exigir a credencial de cliente; a credencial aceita MUST vir de
  configuração (não do código), aceitando o valor atual dos apps por compatibilidade.
- **FR-008**: A rota de imagem MUST aceitar a credencial na URL (compatibilidade com componente de imagem)
  e MUST validá-la antes de qualquer acesso a banco.
- **FR-009**: Nenhuma credencial, host ou senha de banco MUST existir no código, testes ou documentação.
- **FR-010**: Respostas de erro MUST NOT expor detalhes de infraestrutura (host, connection string, pilha);
  mensagens de negócio vindas da procedure continuam repassadas.
- **FR-011**: Parâmetros MUST chegar às procedures sempre parametrizados, nunca concatenados em SQL.

**Regras de negócio preservadas**

- **FR-012**: O horário do evento de portaria MUST ser normalizado exatamente como o legado (zero à
  esquerda na hora quando o trecho antes do primeiro `:` tem menos de 13 caracteres).
- **FR-013**: A imagem do documento MUST ser devolvida com o tipo de conteúdo correspondente ao tipo do
  arquivo gravado, com JPEG como padrão quando o tipo é desconhecido.
- **FR-014**: O arquivo em base64 MUST ser decodificado de forma estrita; base64 inválido MUST ser
  recusado; prefixo `data:` MUST ser aceito e removido.

**Correções de defeitos do legado (cada uma com teste de regressão)**

- **FR-015** (R-05/R-06): Cada requisição MUST produzir exatamente uma resposta.
- **FR-016** (R-04): Toda falha MUST produzir resposta dentro do tempo limite; nenhuma falha MUST
  derrubar o processo.
- **FR-017** (R-03): Requisições concorrentes, inclusive para bancos diferentes, MUST NOT interferir umas
  nas outras.
- **FR-018** (R-07): Entradas obrigatórias ausentes ou com tipo inválido MUST gerar mensagem legível
  antes de chamar a procedure.
- **FR-019**: `Mensagem` MUST ser sempre texto (o legado devolvia `{}` em erros de programação).

**Operação**

- **FR-020**: O health check legado MUST continuar respondendo `{"msg":"ok"}` sem autenticação; um
  readiness separado MUST verificar cada banco.
- **FR-021**: A configuração MUST ser validada ao iniciar, com falha rápida e mensagem que cita a variável
  sem mostrar o valor.
- **FR-022**: A aplicação MUST se recusar a conectar em banco real sem liberação explícita de ambiente.
- **FR-023**: Cada requisição MUST gerar log estruturado (identificador, rota, status, duração, procedure)
  sem dados pessoais nem conteúdo de arquivo.
- **FR-024**: A porta de escuta MUST ser configurável, com padrão igual ao do legado.

**Qualidade (regra mais importante do usuário)**

- **FR-025**: Cada critério de aceitação MUST ter teste automatizado escrito antes da implementação e
  visto falhando pelo motivo esperado.
- **FR-026**: Cada defeito do legado (R-03…R-08) e cada defeito encontrado durante a reescrita MUST ter um
  teste de regressão com prova de mutação registrada.
- **FR-027**: A suíte MUST ter camadas unitária, de integração, de contrato (paridade com o legado) e
  ponta a ponta, todas sem acesso aos bancos reais.
- **FR-028**: Nenhuma tarefa desta feature MUST exigir que o agente de IA acesse os bancos; validações
  de banco MUST ser registradas em `.claude/db/docs`.

### Key Entities

- **Evento de portaria**: registro de entrada/saída; portaria, horário, veículo, placa, condutor, tipo,
  empresa, documento, origem, crachá.
- **Documento de portaria**: identificação da pessoa (número do documento) com dados cadastrais e arquivo.
- **Arquivo do documento**: conteúdo binário (foto), tipo de arquivo, descrição, tipo de operação.
- **Saída por crachá**: dados devolvidos para a saída de quem tem o crachá.
- **Nota de embarque**: chave/código lido que dispara o apontamento, por empresa (Royce, DS Plastic).
- **Pedido de separação / Item do pedido**: lista de pedidos por código e itens por pedido.
- **Cliente da API**: app identificado pela credencial enviada.
- **Procedure**: operação do ERP com nome, banco, parâmetros tipados e formato de retorno.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% das 11 rotas têm teste de contrato comparando a resposta da nova API com o comportamento
  documentado do legado; 0 divergências fora da lista de decisões aprovadas.
- **SC-002**: Os apps de portaria, coletor de NF e separação funcionam com a nova API sem nenhuma
  atualização (verificado em homologação pelo usuário).
- **SC-003**: 100% dos defeitos R-03…R-08 têm teste de regressão que falha sem a correção (prova de
  mutação registrada no relatório da task).
- **SC-004**: Em um teste com 50 requisições simultâneas misturando os quatro bancos, 0 respostas erradas
  ou perdidas e 0 travamentos.
- **SC-005**: 0 requisições sem resposta em testes de falha de banco; toda falha responde em até o tempo
  limite configurado (padrão 30 s).
- **SC-006**: 0 credenciais em código, testes, docs e histórico da branch nova (verificado por varredura
  de segredos no gate).
- **SC-007**: O agente executa 0 comandos contra os bancos durante toda a feature (trava ativa e testada).
- **SC-008**: Cobertura de linhas ≥ 95% nas regras de negócio e casos de uso; suíte completa (sem e2e
  pesado) roda em menos de 60 s numa máquina de desenvolvimento.
- **SC-009**: A sobrecarga da nova API sobre a procedure (medida com gateway falso) é menor que 20 ms no
  p95.

## Assumptions

- **Decisões de compatibilidade** (podem ser revistas pelo usuário antes da implementação, listadas em
  `research.md` como D-01…D-12): modo compatível ligado por padrão; credencial atual dos apps continua
  aceita; base64 inválido passa a ser recusado (era gravado corrompido); `Mensagem` vira sempre texto;
  query repetida é recusada.
- O comportamento das procedures (assinaturas, colunas, tipos de retorno) é confirmado pelo usuário
  executando os pedidos em `.claude/db/docs` (001–005); enquanto pendentes, os testes usam fixtures
  derivadas do código legado e as tasks dependentes ficam marcadas como bloqueadas.
- A nova API roda lado a lado com a legada (outra porta) para homologação; o corte é decisão do usuário.
- Os aplicativos clientes e as procedures ficam fora do escopo; nenhuma procedure é alterada.
- Não existe banco de homologação; testes de integração do acesso a SQL usam um SQL Server descartável em
  contêiner local com procedures falsas de mesma assinatura (nunca os bancos reais), opt-in e pulados
  com aviso sem Docker.
- HTTPS continua responsabilidade do servidor/proxy de implantação.
