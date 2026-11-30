# Evidências da implementação (spec 002)

Ambiente: Windows 11, Node v24.13.0, Bun 1.3.9, `sharp` 0.35.5 (libvips 8.18.7, libwebp 1.6.0, mozjpeg),
branch `fix-formato-webp` (base `refactoring` `cc81dd9`). Nada foi executado contra banco: o legado roda
só com `mssql` falso e guard de rede (harness e `*.check.cjs`).

## T001: linha de base (2026-11-30)

- `bun run characterize`: 14/14 checks e **38/38** golden ✔.
- `bun run check`: **vermelho na etapa Biome antes de qualquer mudança**: 52 erros de formatação, todos de
  fim de linha. Causa: `core.autocrlf=true` (configuração global do Windows) gerava CRLF na cópia de
  trabalho; o índice estava 100% em LF (`git ls-files --eol`: 165 `i/lf`).
  - Correção: `.gitattributes` com `* text=auto eol=lf` (dívida já listada em `05-riscos-e-debitos.md`) e
    conversão CRLF → LF dos 153 arquivos rastreados na cópia de trabalho. `git diff` não mostrou nenhuma
    diferença de conteúdo além das edições de documentação.
- `check-secrets` acusou 11 ocorrências do token fixo dos apps em `specs/002-formato-webp/`, nas referências
  e no contrato. O valor foi trocado por `<token-dos-apps>` (constituição VI), e a troca está registrada em
  `referencias/README.md`.
- Depois disso: `bun run check` ✔ (257 pass, 0 achado de segredo, testes do hook OK).

## T002: dependência

- `sharp` **0.35.5** (publicada em 27/09/2026). A 0.35.6 saiu em 28/11/2026, com menos de 2 semanas, e foi
  descartada. Requer `node >=20.9.0`, declarado em `engines`. O `package-lock.json` só ganhou entradas
  novas, inclusive `@img/sharp-linux-x64` (Vercel). Nenhuma dependência existente mudou.

## T003: imagens de teste

Geradas por código em `app/tests/fixtures/imagens/gerar.cjs` (determinístico: mesma semente, mesmos bytes;
conferido com `Buffer.equals`). Ficam em memória, então **nenhum binário foi versionado** (desvio
consciente da T003, que previa gravar arquivos). `node gerar.cjs <pasta>` grava os arquivos para inspeção.
Medidas: foto do app 1200×1600 JPEG q90 = 573.627 B; WebP q80 = 353.220 B.

## Sonda do `sharp` (pendência da research W-06)

| Pergunta | Resultado |
|---|---|
| Kernel `linear` existe? | sim |
| Aplica a orientação EXIF do PNG? | **sim** (orientação 6 em PNG → 20×40 em pé) |
| Saída WebP leva EXIF? | não |
| Limite de pixels | `Input image exceeds pixel limit` com 10001×10000; exatamente 100 MP passa |
| JPEG truncado | erro `premature end of JPEG image` → ilegível |

## Ciclos vermelho → verde

| Task | Teste | Vermelho observado (motivo esperado) | Verde |
|---|---|---|---|
| T005 | `imagem-formato.check.cjs` | `Cannot find module …/src/imagem/formato.js`; com módulo vazio, 29/29 falham por valor (`actual: undefined, expected: 'image/webp'`) | 29/29 |
| T006 | harness, 7 cenários `documento.*` | `documento.imagem` `image/jpg` ≠ `image/jpeg`; `zero-linhas` e `conteudo-nulo` **sem resposta** (R-10 reproduzido de novo); `conteudo-vazio` 200 com corpo vazio | 42/42 |
| T009 | `imagem-regra.check.cjs` | módulo vazio: 17/17 falham (`actual: undefined, expected: 'tratado'`) | 17/17 |
| T010 | `imagem-padrao.check.cjs` | `Cannot find module …/padrao.js` | 9/9 |
| T013 | `imagem-entrada.check.cjs` | `Cannot find module …/entrada.js` | 13/13 |
| T014 | `imagem-motor.check.cjs` (sharp real) | `Cannot find module …/tratarFoto.js`. Por desenho, módulo do projeto ausente é vermelho e só a falta do `sharp` pula com aviso | 14/14, 0 pulado |
| fake | `fake-mssql.check.cjs`, buffer grande como resumo | 1 falha (base64 inteiro no lugar do resumo) | 11/11 |
| T016 | `imagem-rota.check.cjs` (Express real, mssql falso) | 10/17 falham (casos tratados). Os 7 que passavam caracterizam o comportamento de hoje; **o P04 passava sem a correção** e foi reforçado para exigir a decisão `original` no log | 17/17 |

Achados durante a implementação:

- O Express já envia `X-Content-Type-Options: nosniff` nos erros HTML (404, 400, 413). O harness passou a
  registrar o cabeçalho, e os golden `rota.inexistente`, `portaria.json-malformado` e
  `portaria.corpo-maior-que-20mb` foram atualizados à mão (comportamento preexistente, não mudança).
- `MontaDescricao` do Storage corta o nome no último ponto. Com documento `12.345.678-9`, gravaria
  `12.345`. O port não corta (teste `documento_com_pontos_nao_e_cortado_como_se_fosse_extensao`).
- `@V_TpOperacao char(1)` com collation CI: `i` e `Incluir` incluem no banco. A API trata a foto pelo mesmo
  critério (1º caractere `I`/`i`). Teste `inclusao_em_minuscula_ou_truncada_…`.

## T012: revisão da regra contra o C# (`TratamentoImagem.cs`, `9de9cfb`)

| Passo do contrato | C# | Port (`src/imagem/regra.js`) | Igual? |
|---|---|---|---|
| Constantes 0,85 / 5 / 4 / 30 / 100 | linhas 88-98 | topo do arquivo | sim |
| Original serve | 257-261 (`EhReconhecidoPeloAce4 && emPe && SemAjuste && maiorLado <= DimMax && bytes <= TamMax`) | `originalServe` (sem ajuste é sempre verdadeiro na portaria) | sim |
| Destino / alternativo | 264-272, `FormatoDestino` 452-473, `FormatoOrigem` 476-489 | `formatoDestino`, `formatoOrigem` | sim |
| Dimensão inicial | 275-279, `Math.Round` (para o par) | `arredondar` | sim (R13) |
| Laço e parada | 284-302 | `for` com `rodada > 0` | sim (R05, R07) |
| Mínima primeiro e `continue` | 308-314 (`menorTamanho` inclui a mínima) | idem | sim (contagem de chamadas no R05) |
| Qualidades | `Qualidades` 434-450 | `qualidades` | sim (R11) |
| Alternativo estritamente menor | 330-339 (`<`) | `<` | sim (empate) |
| Original ≤ escolhido | 342 (`<=`) | `<=` | sim (R02) |
| Fundo branco no JPEG | `Redimensionar(..., destino == Jpeg)` | `flatten` ao codificar JPEG. Equivalente: só JPEG de origem (opaco) ou destino JPEG passa por JPEG | sim |
| Nada coube | 383-410 | idem; mensagem com `Math.ceil` | sim |
| `Math.Pow` × `**` | double IEEE nos dois | possível diferença de 1 ulp só em limites ,5 exatos; não observada nos casos | risco residual baixo |

## T018: tempo (local, Windows, sem carga)

`tratarFoto` com a foto do app 1200×1600: **416 ms**, rodada 0, q80, 573.627 → 353.220 B (SC-006: < 2 s).
Pior caso (`TamMaxKB=1`, 8 rodadas pulando pela mínima): cerca de 650 ms no teste P11. O tempo na Vercel
ainda não foi medido.

## T019: prova de mutação (script em scratch, com cópia e restauração conferida por SHA-256)

| Mutante | Ficou vermelho em |
|---|---|
| M1 `Math.round` no lugar de meio para o par | R13, R14, `arredondar_meio_para_o_par` |
| M2 original antes das tentativas | R01, R02, R03, R06, R09, empate |
| M3 alternativo com `<=` | empate |
| M4 não pular a rodada quando a mínima não cabe | R05 (contagem de chamadas) |
| M5 qualidades sem o mínimo | `qualidades_…_tentam_o_minimo` |
| M6 parada sem `n > 4` com piso 0 | R07 |
| M7 `writeHead` antes de ler a linha (R-10) | 7 cenários `documento.*` do harness |
| M8 tratamento ligado sem `TRATAR=1` | P01, `tratar_true_nao_liga`, 2 testes do padrão |
| M9 WebP sem conferir `WEBP` | C14 |
| M10 base64 sem validação (R-06) | `base64_invalido_devolve_null` (a rota recusa mesmo assim pela detecção de formato: defesa em profundidade) |
| M11 rótulo fixo `image/jpg` | 4 cenários de leitura |
| M12 sem o tratamento no `IncluiDoc` | 11 testes de rota |

Resultado: **12/12 mutantes mortos**, todos os arquivos restaurados (hash igual ao original).

## T020: suíte completa

`bun run characterize`: 115/115 checks, 42/42 golden ✔. `bun run check`: ✔ (Biome, `tsc`, 257 testes do
app, cobertura do domínio, `check-secrets` 0 achados, hook de banco).

## Pendente (executado pelo usuário)

- T023: homologação (quickstart). T024: produção. T004: painel da Vercel e db/007 "antes".

## T021: revisão independente (subagente sem o contexto da implementação) e correções

| # | Achado | Severidade | Ação | Prova |
|---|---|---|---|---|
| 1 | `require("sharp")` na carga do módulo: sem o binário, **a API inteira caía**, mesmo com o tratamento desligado | Alta | Motor carregado só quando o tratamento roda | `imagem-sem-sharp.check.cjs`: vermelho "a API não subiu" → verde (2/2). Desfazer a correção é exatamente o estado vermelho observado |
| 2 | JPEG sem EOI ou com o fim cortado é recusado; o Storage provavelmente aceitaria | Média | Recusa mantida, registrada como divergência D5 para decisão | contrato §6 |
| 3 | 6 mutantes de valor-limite (`<` × `<=`) sobreviviam | Média | 5 testes de limite (350 KB exatos e +1 byte, 2000 × 2001 px, original = tratado, codificada = limite, rodada no piso) | os 6 mutantes reaplicados: **6/6 vermelhos**, arquivo restaurado (SHA-256) |
| 4 | Harness herdava `PORTARIA_IMG_*` do shell (40/42 com `TRATAR=1`) | Média | Limpa as variáveis no início; cada cenário declara as suas | vermelho 40/42 reproduzido → 42/42 com `TRATAR=1` e `TamMaxKB=1` no shell |
| 5 | Pico de memória (até 423 MB numa imagem de uma cor 9999×9999) | Média | Documentado (W-13): memória da função ≥ 1 GB; limite de pixels próprio da portaria como decisão | números na research |
| 6 | Base64 recusa base64url e espaços que o legado aceitava | Baixa | Mudança consciente documentada no contrato (os apps mandam base64 padrão) | contrato, passo 3 |
| 7 | `validaDocumento` aceitava `true`, listas, objetos e controle | Baixa | Só texto ou número finito; controle recusado; mensagem "Documento com caractere inválido." | 3 testes vermelhos → verdes |
| 8 | `\s` do JS e `toUpperCase` ≠ `int.TryParse` e `OrdinalIgnoreCase` | Baixa | Espaços só `\t-\r` e o espaço ASCII; `S`/`s` literais | 2 testes vermelhos → verdes |
| 9 | Exceção inesperada sem teste | Baixa | Coberta pelo teste sem `sharp` (404 de falha técnica, 0 chamadas, log `resultado: "falha"`) | `imagem-sem-sharp.check.cjs` |

Confirmado pela revisão sem problema: ordem dos passos igual a `TratamentoImagem.cs`; `formato.js` igual a
`FormatoImagem.cs`; desligado = byte a byte igual; R-05 inalterado; log sem dado pessoal.
