# Validações de banco (executadas SOMENTE pelo usuário)

## Regra (trava)

O agente **nunca** executa `select`, `insert`, `update`, `delete`, `exec` de procedure nem qualquer outra
conexão aos bancos desta aplicação (`manbrape_pro`, `royce`, `royce_ctg`, `Airo_DsAruja_Pro`), nem sobe a
API (legada ou nova) apontando para eles. Isto vale **acima** da regra geral da pasta Ace4 (que liberava
`select`/`insert`): aqui, nem isso.

Tudo o que precisar de confirmação no banco vira um arquivo nesta pasta, escrito pelo agente e executado
pelo usuário, que devolve o resultado (colando a saída ou salvando em `resultados/`).

### Como a trava é aplicada

| Camada | Onde | O que faz |
|---|---|---|
| Hook `PreToolUse` | `.claude/settings.json` → `.claude/hooks/trava-banco-royce.py` | Nega comandos Bash/PowerShell com cliente SQL (`sqlcmd`, `Invoke-Sqlcmd`, `bcp`...), hosts/bancos da aplicação, driver `mssql`/`tedious` em linha, start da API (`npm/bun start`, `nodemon`, `node|bun src/index.*`, `pm2 start`) e `APP_DB_ALLOW_REAL` |
| Testes do hook | `.claude/hooks/test_trava_banco_royce.py` | `python -I .claude/hooks/test_trava_banco_royce.py` (49 casos; vermelho → verde → mutação registrados em 2026-11-25). Start da API nova (`main.ts`, `bun run dev/serve`) só passa com `DB_DRIVER=fake` no comando |
| Constituição | `.specify/memory/constitution.md`, princípio I | Regra de projeto para o spec-kit |
| Código novo | spec `001-bun-elysia-rewrite` | O app só conecta em banco real com `APP_DB_ALLOW_REAL=1`; testes rodam com executor de procedure falso |

A trava é por padrão de texto: não substitui disciplina. Se um comando escapar dela, a regra continua
valendo. Falso positivo (ex.: `grep` por um IP) se resolve usando as ferramentas Read/Grep, não
contornando o hook.

## Formato de cada pedido de validação

Arquivo `NNN-assunto.md` (ex.: `001-assinaturas-das-procedures.md`):

```markdown
# NNN: <assunto>
- Status: pendente | respondido | descartado
- Origem: <task Txxx / spec / bug R-xx>
- Banco: <banco>
- Por que precisa: <decisão que depende do resultado>

## Script (somente leitura sempre que possível)
<sql no padrão Ace4>

## Resultado esperado / o que procurar
## Resultado (preenchido pelo usuário)
```

SQL segue o padrão de `C:\Users\matth\source\repos\Ace4\CLAUDE.md` (minúsculas, sem `dbo.`, sem `;`).

## Índice

| Nº | Assunto | Status |
|---|---|---|
| [001](001-assinaturas-das-procedures.md) | Parâmetros, tipos e result sets das 9 procedures | pendente |
| [002](002-amostras-de-retorno.md) | Amostras anonimizadas de retorno para fixtures de contrato | pendente |
| [003](003-usuario-de-banco-minimo.md) | Usuário de banco com permissão mínima (só `exec` nas 9 procs) | pendente |
| [004](004-tipos-de-arquivo-portaria.md) | `TpArq` gravados em `Sc_Ger_M_PortariaArquivo` (content-type da imagem) | respondido em parte (2026-11-30) |
| [005](005-procedure-teste-codigo-barra.md) | `Sc_Mob_M_TesteCodigoBarra` é a procedure definitiva da DS? | pendente |
| [006](006-versao-procedures-arquivo-manbrape.md) | Versão das procedures de arquivo, bancos `_Doc` e gravação externa em `manbrape_pro` | pendente |
| [007](007-medicao-fotos-portaria.md) | Medição das fotos da portaria antes e depois da conversão WebP (spec 002) | pendente |

Definições de objetos já recebidas (texto como colado): [`../definicoes/`](../definicoes/README.md).
