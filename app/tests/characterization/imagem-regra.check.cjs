/**
 * Spec 002, T009: regra de imagem do ERP (ImgAdequarAoPadrao, como portada no Ace4Storage) com codificador
 * FALSO injetado, para provar as decisões e a ordem dos passos sem depender do codificador real.
 * Oráculo: specs/002-formato-webp/contracts/regra-imagem-erp.md §4 e §7 (R01–R14).
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const regra = require(path.resolve(__dirname, "..", "..", "..", "src", "imagem", "regra.js"));

const PADRAO = Object.freeze({
  converteWebp: true,
  qualidadeMin: 70,
  qualidadeMax: 80,
  tamMaxKB: 350,
  dimMinReducao: 600,
  dimMax: 2000,
});
const KB = 1024;
const K = { jpeg: 0.1, webp: 0.07, png: 0.5 };

/** Codificador falso do contrato §7: tamanho = l × a × k × q/100 (PNG sem fator). Registra as chamadas. */
function codificadorFalso(tamanho = (l, a, f, q) => Math.round(l * a * K[f] * (f === "png" ? 1 : q / 100))) {
  const chamadas = [];
  const codificar = async ({ largura, altura, formato, qualidade }) => {
    chamadas.push({ largura, altura, formato, qualidade });
    return Buffer.alloc(tamanho(largura, altura, formato, qualidade));
  };
  return { codificar, chamadas };
}

function imagem({ largura, altura, kb, formato = "jpeg", emPe = true, temTransparencia = false }) {
  return { largura, altura, bytes: Buffer.alloc(Math.round(kb * KB), 7), formato, emPe, temTransparencia };
}

test("R01_jpeg_do_app_vira_webp_na_rodada_0_com_qualidade_80", async () => {
  const { codificar, chamadas } = codificadorFalso();
  const r = await regra.adequarAoPadrao(imagem({ largura: 1200, altura: 1600, kb: 300 }), PADRAO, codificar);
  assert.equal(r.tipo, "tratado");
  assert.equal(r.extensao, "webp");
  assert.deepEqual([r.largura, r.altura, r.qualidade, r.rodada], [1200, 1600, 80, 0]);
  assert.equal(r.conteudo.length, 107520);
  // Ordem: mínima primeiro (otimização), depois 80, e o alternativo (JPEG) só depois de caber
  assert.deepEqual(
    chamadas.map((c) => `${c.formato}:${c.qualidade}`),
    ["webp:70", "webp:80", "jpeg:80"],
  );
});

test("R02_original_menor_que_o_melhor_resultado_fica_a_original_sem_recompressao", async () => {
  const entrada = imagem({ largura: 1200, altura: 1600, kb: 100 });
  const { codificar, chamadas } = codificadorFalso();
  const r = await regra.adequarAoPadrao(entrada, PADRAO, codificar);
  assert.equal(r.tipo, "original");
  assert.equal(r.extensao, "jpg");
  assert.equal(r.conteudo, entrada.bytes, "os bytes originais, o mesmo Buffer");
  assert.deepEqual([r.largura, r.altura], [1200, 1600]);
  // Mesmo servindo, as tentativas rodaram (passo 4 do contrato: a ordem do ERP)
  assert.ok(chamadas.length > 0);
});

test("R03_alternativo_estritamente_menor_vence_o_webp", async () => {
  const { codificar } = codificadorFalso((l, a, f, q) =>
    Math.round(l * a * (f === "webp" ? 0.12 : K[f]) * (q / 100)),
  );
  const r = await regra.adequarAoPadrao(imagem({ largura: 1200, altura: 1600, kb: 300 }), PADRAO, codificar);
  assert.equal(r.tipo, "tratado");
  assert.equal(r.extensao, "jpg");
  assert.equal(r.qualidade, 80);
  assert.equal(r.conteudo.length, 153600);
});

test("empate_entre_destino_e_alternativo_fica_o_destino", async () => {
  const { codificar } = codificadorFalso(() => 100 * KB);
  const r = await regra.adequarAoPadrao(imagem({ largura: 1200, altura: 1600, kb: 300 }), PADRAO, codificar);
  assert.equal(r.tipo, "tratado");
  assert.equal(r.extensao, "webp");
});

test("R04_foto_maior_que_dimmax_reduz_para_2000_sem_ampliar", async () => {
  const { codificar } = codificadorFalso();
  const r = await regra.adequarAoPadrao(imagem({ largura: 4000, altura: 3000, kb: 2930 }), PADRAO, codificar);
  assert.equal(r.tipo, "tratado");
  assert.deepEqual([r.extensao, r.largura, r.altura, r.qualidade, r.rodada], ["webp", 2000, 1500, 80, 0]);
});

test("R05_nada_cabe_e_original_nao_serve_bloqueia_com_a_mensagem_do_erp", async () => {
  const { codificar, chamadas } = codificadorFalso();
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 4000, altura: 3000, kb: 2930 }),
    { ...PADRAO, tamMaxKB: 1 },
    codificar,
  );
  assert.equal(r.tipo, "bloqueado");
  assert.equal(
    r.mensagem,
    "Não é possível incluir: A imagem ficou com 15 KB e o limite é 1 KB. " +
      "Entre em contato com o suporte para revisar o padrão de imagens.",
  );
  // Rodadas 0 a 7 (2000, 1700, 1445, 1228, 1044, 887, 754, 641); 545 < 600 para. Uma chamada por rodada:
  // a mínima não cabe e a rodada é pulada sem tentar as outras qualidades.
  assert.deepEqual(r.rodadas, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(
    chamadas.map((c) => Math.max(c.largura, c.altura)),
    [2000, 1700, 1445, 1228, 1044, 887, 754, 641],
  );
  assert.ok(chamadas.every((c) => c.formato === "webp" && c.qualidade === 70));
});

test("R06_nada_cabe_mas_original_serve_grava_a_original", async () => {
  const entrada = imagem({ largura: 1000, altura: 1000, kb: 200 });
  const { codificar } = codificadorFalso(() => 500 * KB);
  const r = await regra.adequarAoPadrao(entrada, { ...PADRAO, dimMinReducao: 900 }, codificar);
  assert.equal(r.tipo, "original");
  assert.equal(r.conteudo, entrada.bytes);
  assert.deepEqual(r.rodadas, [0]);
});

test("R07_sem_piso_para_depois_da_rodada_4", async () => {
  const { codificar } = codificadorFalso();
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 4000, altura: 3000, kb: 2930 }),
    { ...PADRAO, tamMaxKB: 1, dimMinReducao: 0 },
    codificar,
  );
  assert.equal(r.tipo, "bloqueado");
  assert.deepEqual(r.rodadas, [0, 1, 2, 3, 4]);
  assert.match(r.mensagem, /ficou com 40 KB e o limite é 1 KB/);
});

test("R08_foto_deitada_nao_serve_como_original_mesmo_pequena", async () => {
  const { codificar } = codificadorFalso();
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 1200, altura: 1600, kb: 50, emPe: false }),
    PADRAO,
    codificar,
  );
  assert.equal(r.tipo, "tratado");
  assert.equal(r.extensao, "webp");
});

test("R09_png_com_transparencia_compara_webp_com_png_sem_perda", async () => {
  const { codificar, chamadas } = codificadorFalso();
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 400, altura: 300, kb: 200, formato: "png", temTransparencia: true }),
    PADRAO,
    codificar,
  );
  assert.equal(r.tipo, "tratado");
  assert.equal(r.extensao, "webp");
  assert.deepEqual(chamadas.at(-1), { largura: 400, altura: 300, formato: "png", qualidade: 100 });
});

test("R10_sem_converter_webp_jpeg_recomprimido_maior_fica_a_original", async () => {
  const { codificar, chamadas } = codificadorFalso();
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 1200, altura: 1600, kb: 100 }),
    { ...PADRAO, converteWebp: false },
    codificar,
  );
  assert.equal(r.tipo, "original");
  assert.ok(
    chamadas.every((c) => c.formato === "jpeg"),
    "sem alternativo quando destino = origem",
  );
});

test("R13_dimensao_inicial_arredonda_meio_para_o_par_como_o_dotnet", async () => {
  const { codificar } = codificadorFalso();
  const r = await regra.adequarAoPadrao(imagem({ largura: 4000, altura: 3001, kb: 2930 }), PADRAO, codificar);
  assert.deepEqual([r.largura, r.altura], [2000, 1500]);
});

test("R14_dimensao_da_rodada_arredonda_meio_para_o_par", async () => {
  // Rodada 0 (610×400) não cabe; rodada 1: 518,5 → 518 (Math.round do JS daria 519)
  const { codificar } = codificadorFalso((l) => (l >= 600 ? 999 * KB : 10 * KB));
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 610, altura: 400, kb: 900 }),
    { ...PADRAO, dimMinReducao: 0 },
    codificar,
  );
  assert.equal(r.tipo, "tratado");
  assert.deepEqual([r.largura, r.altura, r.rodada], [518, 340, 1]);
});

test("qualidades_descem_de_5_em_5_e_sempre_tentam_o_minimo", () => {
  assert.deepEqual(regra.qualidades("webp", { qualidadeMax: 80, qualidadeMin: 70 }), [80, 75, 70]);
  assert.deepEqual(regra.qualidades("webp", { qualidadeMax: 83, qualidadeMin: 70 }), [83, 78, 73, 70]);
  assert.deepEqual(regra.qualidades("jpeg", { qualidadeMax: 70, qualidadeMin: 70 }), [70]);
  assert.deepEqual(regra.qualidades("png", { qualidadeMax: 80, qualidadeMin: 70 }), [100]);
});

test("arredondar_meio_para_o_par", () => {
  const casos = [
    [0.5, 0],
    [1.5, 2],
    [2.5, 2],
    [518.5, 518],
    [603.5, 604],
    [1500.5, 1500],
    [1500.4999, 1500],
    [1500.5001, 1501],
    [7, 7],
  ];
  for (const [v, esperado] of casos) assert.equal(regra.arredondar(v), esperado, String(v));
});

test("mensagem_de_bloqueio_arredonda_o_kb_para_cima", () => {
  assert.match(regra.mensagemBloqueio(1025, 350), /ficou com 2 KB e o limite é 350 KB/);
  assert.match(regra.mensagemBloqueio(1024, 350), /ficou com 1 KB/);
});

test("destino_sem_webp_para_formatos_fora_do_ace4", () => {
  const p = { converteWebp: false };
  assert.equal(regra.formatoDestino("gif", p, false), "png");
  assert.equal(regra.formatoDestino("bmp", p, false), "png");
  assert.equal(regra.formatoDestino("heif", p, false), "jpeg");
  assert.equal(regra.formatoDestino("heif", p, true), "png");
  assert.equal(regra.formatoDestino("png", p, true), "png");
  assert.equal(regra.formatoDestino("jpeg", { converteWebp: true }, false), "webp");
});

// ---------- valores-limite das comparações (revisão QA, achado 3): < × <= do C# ----------

test("limite_original_igual_ao_tratado_fica_a_original", async () => {
  const { codificar } = codificadorFalso(() => 100 * KB);
  const r = await regra.adequarAoPadrao(imagem({ largura: 1200, altura: 1600, kb: 100 }), PADRAO, codificar);
  assert.equal(r.tipo, "original");
});

test("limite_original_com_exatamente_350_kb_serve_e_com_1_byte_a_mais_nao", async () => {
  const { codificar } = codificadorFalso(() => 350 * KB + 1); // nada cabe
  const exata = await regra.adequarAoPadrao(
    imagem({ largura: 1200, altura: 1600, kb: 350 }),
    PADRAO,
    codificar,
  );
  assert.equal(exata.tipo, "original");
  const acima = imagem({ largura: 1200, altura: 1600, kb: 350 });
  acima.bytes = Buffer.alloc(350 * KB + 1);
  assert.equal((await regra.adequarAoPadrao(acima, PADRAO, codificar)).tipo, "bloqueado");
});

test("limite_maior_lado_2000_serve_e_2001_nao", async () => {
  const { codificar } = codificadorFalso(() => 999 * KB); // nada cabe
  const r2000 = await regra.adequarAoPadrao(
    imagem({ largura: 2000, altura: 1500, kb: 100 }),
    PADRAO,
    codificar,
  );
  assert.equal(r2000.tipo, "original");
  const r2001 = await regra.adequarAoPadrao(
    imagem({ largura: 2001, altura: 1500, kb: 100 }),
    PADRAO,
    codificar,
  );
  assert.equal(r2001.tipo, "bloqueado");
});

test("limite_codificada_com_exatamente_350_kb_cabe", async () => {
  // Pega os dois pontos: a mínima (pular a rodada) e cada qualidade (continuar) usam "> limite"
  const { codificar } = codificadorFalso(() => 350 * KB);
  const r = await regra.adequarAoPadrao(imagem({ largura: 1200, altura: 1600, kb: 500 }), PADRAO, codificar);
  assert.equal(r.tipo, "tratado");
  assert.deepEqual([r.rodada, r.qualidade, r.conteudo.length], [0, 80, 350 * KB]);
});

test("limite_rodada_com_maior_lado_igual_ao_piso_ainda_roda", async () => {
  // 2000 × 0,85 = 1700 = DimMinReducao: só para ABAIXO do piso
  const { codificar } = codificadorFalso((l) => (l >= 2000 ? 999 * KB : 10 * KB));
  const r = await regra.adequarAoPadrao(
    imagem({ largura: 2000, altura: 1500, kb: 900 }),
    { ...PADRAO, dimMinReducao: 1700 },
    codificar,
  );
  assert.equal(r.tipo, "tratado");
  assert.deepEqual([r.largura, r.altura, r.rodada], [1700, 1275, 1]);
});
