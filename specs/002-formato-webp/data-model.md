# Data Model: Foto do documento da portaria em WebP

Nenhuma tabela nova nem alterada. As entidades abaixo vivem na memória da requisição. As regras completas
estão em [`contracts/regra-imagem-erp.md`](contracts/regra-imagem-erp.md).

## PadraoImagem (configuração)

| Campo | Tipo | Padrão | Variável | Regra |
|---|---|---|---|---|
| `tratar` | booleano | `false` | `PORTARIA_IMG_TRATAR` | só `"1"` liga |
| `converteWebp` | booleano | `true` | `PORTARIA_IMG_ConverteWebp` | vazio → padrão; `S`/`s` → sim; outro → não |
| `qualidadeMin` | inteiro 70–95 | 70 | `PORTARIA_IMG_QualidadeMin` | inválido/<1 → padrão; limita 70–95; `min(min, max)` |
| `qualidadeMax` | inteiro 70–95 | 80 | `PORTARIA_IMG_QualidadeMax` | inválido/<1 → padrão; limita 70–95 |
| `tamMaxKB` | inteiro ≥ 1 | 350 | `PORTARIA_IMG_TamMaxKB` | inválido/<1 → padrão |
| `dimMinReducao` | inteiro ≥ 0 | 600 | `PORTARIA_IMG_DimMinReducao` | inválido/<0 → padrão |
| `dimMax` | inteiro ≥ 1 | 2000 | `PORTARIA_IMG_DimMax` | inválido/<1 → padrão |

Lido uma vez por requisição, por uma função pura `interpretarPadrao(env) -> PadraoImagem`. Assim, mudar a
variável na plataforma vale no próximo deploy ou instância, sem código novo.

## ImagemRecebida (entrada do tratamento)

| Campo | Origem | Regra |
|---|---|---|
| `bytes` | `Arquivo_64` decodificado em modo estrito | não vazio; ≤ 30 MB |
| `formato` | `detectarFormato(bytes)` | `jpeg`, `png`, `webp` aceitos; demais recusados |
| `orientacao` | EXIF (1–8; ausente = 1) | `emPe = (orientacao == 1)` |
| `largura`, `altura` | após aplicar a orientação | `largura × altura ≤ 100.000.000` |

## ResultadoTratamento

União discriminada:

| `tipoResultado` | Campos |
|---|---|
| `tratado` | `conteudo`, `tipo` (`jpg`/`png`/`webp`), `largura`, `altura`, `qualidade`, `rodada` |
| `original` | `conteudo` (= bytes recebidos), `tipo` (extensão do formato real), `largura`, `altura` |
| `bloqueado` | `menorTamanhoBytes`, `mensagem` |

## ParametrosGravacao (`Sc_Ger_M_PortariaArquivo`)

| Parâmetro | Tipo SQL (como hoje) | Tratamento desligado | Tratamento ligado |
|---|---|---|---|
| `V_TpOperacao` | `VarChar` | corpo | corpo |
| `V_Documento` | `VarChar` | corpo | documento validado (trim, ≤ 14) |
| `V_Id_Arquivo` | `Int` | corpo | corpo |
| `V_Id_TpArquivo` | `Int` | corpo | corpo |
| `V_Descricao` | `VarChar` | corpo | `montaDescricao(documento, tipo)` |
| `V_TpArq` | `VarChar` | corpo | `tipo` |
| `V_Conteudo` | `Image` | `Buffer.from(Arquivo_64, "base64")` | `conteudo` do resultado |

## FotoDocumento (leitura)

`rows[0]` de `Sc_Ger_S_Portaria_Doc_Entrada`: `Conteudo` (bytes) e `TpArq` (texto, caixa gravada).
`content-type = tipoDoConteudo(Conteudo, TpArq)` ([`contracts/get-documento.md`](contracts/get-documento.md)).
