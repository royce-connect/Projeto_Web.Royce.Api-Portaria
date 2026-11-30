"use strict";
/**
 * Entrada do envio tratado (spec 002, contracts/post-inserirdocumento.md passos 2, 3 e 8).
 * Puro: sem I/O.
 */

const TAMANHO_DOCUMENTO = 14; // @V_Documento char(14): acima disso a procedure trunca sem erro (R-14)
const TAMANHO_DESCRICAO = 100; // @V_Descricao varchar(100)

const MENSAGEM_SEM_DOCUMENTO = "Informe o documento.";
const MENSAGEM_DOCUMENTO_LONGO = "Documento com mais de 14 caracteres.";
const MENSAGEM_DOCUMENTO_INVALIDO = "Documento com caractere inválido.";
// ":" e "\" (recusados por Sc_Ger_M_Arquivo) e caracteres de controle (C0 e DEL)
// biome-ignore lint/suspicious/noControlCharactersInRegex: recusar controle é o objetivo
const CARACTERE_INVALIDO = /[:\\\u0000-\u001f\u007f]/;

const PREFIXO_DATA_URI = /^data:[^;,]*;base64,/i;
// Alfabeto padrão; padding opcional, só no fim
const BASE64_ESTRITO = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Decodifica base64 sem aceitar lixo (o `Buffer.from` do Node ignora caracteres inválidos: R-06).
 * Remove o prefixo `data:<mime>;base64,` e as quebras de linha. Inválido ou vazio → null.
 * @returns {Buffer|null}
 */
function decodificaBase64Estrito(valor) {
  if (typeof valor !== "string") return null;
  const texto = valor.replace(PREFIXO_DATA_URI, "").replace(/\r?\n/g, "");
  if (texto.length === 0 || !BASE64_ESTRITO.test(texto)) return null;

  const semPadding = texto.replace(/=+$/, "");
  const padding = texto.length - semPadding.length;
  if (semPadding.length % 4 === 1) return null; // tamanho impossível
  if (padding > 0 && texto.length % 4 !== 0) return null; // padding que não fecha o bloco

  const bytes = Buffer.from(semPadding, "base64");
  return bytes.length === 0 ? null : bytes;
}

/**
 * @returns {{documento:string}|{erro:string}}
 */
function validaDocumento(valor) {
  // Só texto ou número finito: true, arrays e objetos não são documento
  const aceito = typeof valor === "string" || (typeof valor === "number" && Number.isFinite(valor));
  if (!aceito) return { erro: MENSAGEM_SEM_DOCUMENTO };
  const documento = String(valor).trim();
  if (documento.length === 0) return { erro: MENSAGEM_SEM_DOCUMENTO };
  if (documento.length > TAMANHO_DOCUMENTO) return { erro: MENSAGEM_DOCUMENTO_LONGO };
  // A Descricao gravada é o documento: Sc_Ger_M_Arquivo recusa ":" e "\" nela; controle quebraria a descrição
  if (CARACTERE_INVALIDO.test(documento)) return { erro: MENSAGEM_DOCUMENTO_INVALIDO };
  return { documento };
}

/**
 * Adaptação do `MontaDescricao` do Storage: na portaria o nome é o documento inteiro (não um nome de
 * arquivo), então nada é cortado no último ponto. Corta o nome para caber em 100 caracteres com a extensão.
 */
function montaDescricao(documento, extensao) {
  const sufixo = extensao ? `.${extensao}` : "";
  const maximo = TAMANHO_DESCRICAO - sufixo.length;
  return (documento.length > maximo ? documento.slice(0, maximo) : documento) + sufixo;
}

module.exports = { decodificaBase64Estrito, montaDescricao, validaDocumento };
