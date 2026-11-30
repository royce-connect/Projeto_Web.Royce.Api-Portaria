/**
 * Spec 002, T010: padrão de imagem lido do ambiente, com a mesma interpretação do PadraoImagem.Interpretar
 * do Ace4Storage (valor inválido usa o padrão SIS_IMG*; qualidade 70–95; mínimo ≤ máximo).
 * Oráculo: specs/002-formato-webp/contracts/regra-imagem-erp.md §1 (R11, R12, R15, R16) e data-model.md.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { interpretarPadrao } = require(
  path.resolve(__dirname, "..", "..", "..", "src", "imagem", "padrao.js"),
);

const SIS_IMG = {
  tratar: false,
  converteWebp: true,
  qualidadeMin: 70,
  qualidadeMax: 80,
  tamMaxKB: 350,
  dimMinReducao: 600,
  dimMax: 2000,
};

test("ambiente_vazio_usa_o_padrao_sis_img_e_tratamento_desligado", () => {
  assert.deepEqual(interpretarPadrao({}), SIS_IMG);
});

test("so_o_valor_1_liga_o_tratamento", () => {
  const liga = (v) => interpretarPadrao({ PORTARIA_IMG_TRATAR: v }).tratar;
  assert.equal(liga("1"), true);
  for (const v of ["", "0", "true", "S", " 1", "01", "2"]) assert.equal(liga(v), false, JSON.stringify(v));
});

test("R15_valores_invalidos_usam_o_padrao_sem_erro", () => {
  const p = interpretarPadrao({
    PORTARIA_IMG_QualidadeMax: "abc",
    PORTARIA_IMG_TamMaxKB: "0",
    PORTARIA_IMG_DimMinReducao: "-1",
    PORTARIA_IMG_DimMax: "1.5",
    PORTARIA_IMG_ConverteWebp: "x",
  });
  assert.deepEqual(
    [p.qualidadeMax, p.tamMaxKB, p.dimMinReducao, p.dimMax, p.converteWebp],
    [80, 350, 600, 2000, false],
  );
});

test("converte_webp_vazio_e_padrao_s_qualquer_caixa_e_sim", () => {
  const cw = (v) => interpretarPadrao({ PORTARIA_IMG_ConverteWebp: v }).converteWebp;
  assert.equal(cw(""), true);
  assert.equal(cw("S"), true);
  assert.equal(cw("s"), true);
  assert.equal(cw("N"), false);
  assert.equal(cw("Sim"), false);
});

test("R16_qualidade_limitada_entre_70_e_95", () => {
  const p = interpretarPadrao({
    PORTARIA_IMG_QualidadeMax: "100",
    PORTARIA_IMG_QualidadeMin: "50",
  });
  assert.deepEqual([p.qualidadeMin, p.qualidadeMax], [70, 95]);
});

test("R12_minimo_acima_do_maximo_vira_o_maximo", () => {
  const p = interpretarPadrao({
    PORTARIA_IMG_QualidadeMax: "80",
    PORTARIA_IMG_QualidadeMin: "90",
  });
  assert.deepEqual([p.qualidadeMin, p.qualidadeMax], [80, 80]);
});

test("R11_configuracao_fora_do_passo_de_5_e_aceita", () => {
  const p = interpretarPadrao({
    PORTARIA_IMG_QualidadeMax: "83",
    PORTARIA_IMG_QualidadeMin: "70",
  });
  assert.deepEqual([p.qualidadeMin, p.qualidadeMax], [70, 83]);
});

test("inteiro_como_int_tryparse_aceita_sinal_e_espacos_e_recusa_decimal_e_expoente", () => {
  const tam = (v) => interpretarPadrao({ PORTARIA_IMG_TamMaxKB: v }).tamMaxKB;
  assert.equal(tam(" 200 "), 200);
  assert.equal(tam("+200"), 200);
  assert.equal(tam("200.5"), 350);
  assert.equal(tam("1e3"), 350);
  assert.equal(tam("2147483648"), 350, "fora de int32");
  assert.equal(tam("1"), 1, "mínimo aceito");
});

test("piso_zero_e_valido_e_desliga_o_piso", () => {
  assert.equal(interpretarPadrao({ PORTARIA_IMG_DimMinReducao: "0" }).dimMinReducao, 0);
});

test("espacos_unicode_nao_sao_aceitos_como_no_int_tryparse", () => {
  // Revisão QA, achado 8: o .NET só aceita \t-\r e espaço ASCII nas pontas
  const tam = (v) => interpretarPadrao({ PORTARIA_IMG_TamMaxKB: v }).tamMaxKB;
  assert.equal(tam("\u00a0200"), 350, "NBSP");
  assert.equal(tam("200\u2003"), 350, "EM SPACE");
  assert.equal(tam("\t200\r\n"), 200, "controle ASCII aceito");
});

test("converte_webp_compara_so_s_ascii_sem_caixa", () => {
  // "ſ".toUpperCase() === "S" em JS; OrdinalIgnoreCase do .NET não iguala
  assert.equal(interpretarPadrao({ PORTARIA_IMG_ConverteWebp: "\u017f" }).converteWebp, false);
});
