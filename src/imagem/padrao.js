"use strict";
/**
 * Padrão de imagem da portaria lido do ambiente. Mesma interpretação do `PadraoImagem.Interpretar` do
 * Ace4Storage (Servicos/PadraoImagem.cs): valor ausente ou inválido usa o padrão do cadastro SIS_IMG* do ERP
 * e nunca gera erro. Contrato: specs/002-formato-webp/contracts/regra-imagem-erp.md §1.
 */

const PADRAO_CONVERTE_WEBP = true;
const PADRAO_QUALIDADE_MIN = 70;
const PADRAO_QUALIDADE_MAX = 80;
const PADRAO_TAM_MAX_KB = 350;
const PADRAO_DIM_MIN_REDUCAO = 600;
const PADRAO_DIM_MAX = 2000;

// Abaixo de 70 o texto das fotos borra; acima de 95 o arquivo cresce sem ganho visível
const QUALIDADE_LIMITE_MIN = 70;
const QUALIDADE_LIMITE_MAX = 95;

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

/** Como `int.TryParse` (NumberStyles.Integer): espaços nas pontas e sinal; sem decimal nem expoente. */
function inteiro(valor, padrao, minimo) {
  // Espaço do .NET aqui: só \t-\r e o espaço ASCII (o \s do JS aceitaria NBSP e outros espaços Unicode)
  if (typeof valor !== "string" || !/^[\t-\r ]*[+-]?[0-9]+[\t-\r ]*$/.test(valor)) return padrao;
  const numero = Number(valor.replace(/[\t-\r ]/g, ""));
  if (!Number.isSafeInteger(numero) || numero < INT32_MIN || numero > INT32_MAX || numero < minimo) return padrao;
  return numero;
}

function limita(valor, minimo, maximo) {
  return Math.max(minimo, Math.min(maximo, valor));
}

/**
 * @param {Record<string, string|undefined>} env normalmente `process.env`
 */
function interpretarPadrao(env) {
  const converteWebp = env.PORTARIA_IMG_ConverteWebp;
  const qualidadeMax = limita(
    inteiro(env.PORTARIA_IMG_QualidadeMax, PADRAO_QUALIDADE_MAX, 1),
    QUALIDADE_LIMITE_MIN,
    QUALIDADE_LIMITE_MAX,
  );
  const qualidadeMin = limita(
    inteiro(env.PORTARIA_IMG_QualidadeMin, PADRAO_QUALIDADE_MIN, 1),
    QUALIDADE_LIMITE_MIN,
    QUALIDADE_LIMITE_MAX,
  );

  return {
    tratar: env.PORTARIA_IMG_TRATAR === "1",
    converteWebp:
      converteWebp === undefined || converteWebp === "" ? PADRAO_CONVERTE_WEBP : converteWebp === "S" || converteWebp === "s",
    qualidadeMin: Math.min(qualidadeMin, qualidadeMax),
    qualidadeMax,
    tamMaxKB: inteiro(env.PORTARIA_IMG_TamMaxKB, PADRAO_TAM_MAX_KB, 1),
    dimMinReducao: inteiro(env.PORTARIA_IMG_DimMinReducao, PADRAO_DIM_MIN_REDUCAO, 0),
    dimMax: inteiro(env.PORTARIA_IMG_DimMax, PADRAO_DIM_MAX, 1),
  };
}

module.exports = { interpretarPadrao };
