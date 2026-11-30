/**
 * Spec 002, T005: formato pelos bytes (port de FormatoImagem.Detectar do Ace4Storage) e rótulo da leitura.
 * Oráculo: specs/002-formato-webp/contracts/get-documento.md (C01–C23) e regra-imagem-erp.md §3.
 * Roda com `node --test` (o legado é Node/CommonJS).
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const formato = require(path.resolve(__dirname, "..", "..", "..", "src", "imagem", "formato.js"));

const b64 = (texto) => Buffer.from(texto, "base64");

const WEBP = "UklGRhoAAABXRUJQVlA4IA==";
const JPEG = "/9j/4AAQSkZJRgAB";
const PNG = "iVBORw0KGgoAAAAN";
const DESCONHECIDO = "AAECAwQFBgcICQoL";

// [id, nome de história, conteúdo base64, TpArq, content-type esperado]
const CASOS = [
  ["C01", "webp_com_tparq_webp_sai_como_webp", WEBP, "WEBP", "image/webp"],
  ["C02", "webp_rotulado_jpg_sai_como_webp", WEBP, "JPG", "image/webp"],
  ["C03", "webp_sem_tparq_sai_como_webp", WEBP, null, "image/webp"],
  ["C04", "jpeg_com_tparq_jpg_sai_como_jpeg", JPEG, "JPG", "image/jpeg"],
  ["C05", "jpeg_rotulado_webp_sai_como_jpeg", JPEG, "WEBP", "image/jpeg"],
  ["C06", "png_rotulado_jpg_sai_como_png", PNG, "JPG", "image/png"],
  ["C07", "gif_pelos_bytes", "R0lGODlhAQABAAAA", "", "image/gif"],
  ["C08", "bmp_com_cabecalho_40_e_bmp", "Qk0AAAAAAAAAAAAAAAAoAAAA", "", "image/bmp"],
  ["C09", "bm_com_cabecalho_invalido_nao_e_bmp", "Qk0AAAAAAAAAAAAAAAApAAAA", "", "image/jpeg"],
  ["C10", "tiff_pelos_bytes", "SUkqAAAAAAAAAAAA", "", "image/tiff"],
  ["C11", "heic_pela_caixa_ftyp", "AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWlj", "", "image/heif"],
  ["C12", "avif_pela_caixa_ftyp", "AAAAGGZ0eXBhdmlmAAAAAG1pZjFhdmlm", "", "image/avif"],
  ["C13", "mp4_com_ftyp_nao_e_imagem", "AAAAGGZ0eXBpc29tAAAAAGlzb21pc28y", "", "image/jpeg"],
  ["C14", "riff_wave_nao_e_webp", "UklGRiQAAABXQVZFZm10IA==", "", "image/jpeg"],
  ["C15", "riff_com_11_bytes_e_curto_demais", "UklGRhoAAABXRUI=", "", "image/jpeg"],
  ["C16", "curto_com_tparq_webp_usa_a_extensao", "UklGRhoAAABXRUI=", "webp", "image/webp"],
  ["C17", "tparq_com_caixa_ponto_e_espacos_e_normalizado", DESCONHECIDO, " .Webp ", "image/webp"],
  ["C18", "desconhecido_com_tparq_png_usa_a_extensao", DESCONHECIDO, "PNG", "image/png"],
  ["C19", "pdf_pela_extensao", "JVBERi0xLjcNCiWA", "PDF", "application/pdf"],
  ["C20", "desconhecido_sem_tparq_usa_jpeg", DESCONHECIDO, null, "image/jpeg"],
  ["C21", "desconhecido_com_tparq_estranho_usa_jpeg", DESCONHECIDO, "XYZ", "image/jpeg"],
  ["C22", "jpeg_curto_da_fixture_antiga_usa_a_extensao", "/9j/4AAQ", "JPG", "image/jpeg"],
  ["C23", "png_curto_da_fixture_antiga_usa_a_extensao", "iVBORw0K", "PNG", "image/png"],
];

for (const [id, nome, conteudo, tpArq, esperado] of CASOS) {
  test(`${id}_${nome}`, () => {
    assert.equal(formato.tipoDoConteudo(b64(conteudo), tpArq), esperado);
  });
}

test("tparq_ausente_undefined_usa_jpeg", () => {
  assert.equal(formato.tipoDoConteudo(b64(DESCONHECIDO), undefined), "image/jpeg");
});

test("conteudo_nulo_ou_vazio_usa_so_a_extensao", () => {
  assert.equal(formato.tipoDoConteudo(null, "webp"), "image/webp");
  assert.equal(formato.tipoDoConteudo(Buffer.alloc(0), null), "image/jpeg");
});

test("detectar_devolve_o_formato_e_a_extensao_do_ace4", () => {
  const casos = [
    [WEBP, "webp", "webp"],
    [JPEG, "jpeg", "jpg"],
    [PNG, "png", "png"],
    ["R0lGODlhAQABAAAA", "gif", ""],
    [DESCONHECIDO, "desconhecido", ""],
  ];
  for (const [conteudo, esperado, extensao] of casos) {
    const f = formato.detectarFormato(b64(conteudo));
    assert.equal(f, esperado, conteudo);
    assert.equal(formato.extensao(f), extensao, conteudo);
  }
});

test("reconhecidos_pelo_ace4_sao_so_jpeg_png_e_webp", () => {
  const sim = ["jpeg", "png", "webp"].filter(formato.ehReconhecidoPeloAce4);
  const nao = ["gif", "bmp", "tiff", "heif", "avif", "desconhecido"].filter(formato.ehReconhecidoPeloAce4);
  assert.deepEqual(sim, ["jpeg", "png", "webp"]);
  assert.deepEqual(nao, []);
});

test("ftyp_com_marca_generica_mif1_e_marca_compativel_heic_e_heif", () => {
  // principal mif1 (genérica) e compatível heic a partir do byte 16
  const bytes = Buffer.concat([
    Buffer.from([0, 0, 0, 0x18]),
    Buffer.from("ftypmif1"),
    Buffer.alloc(4),
    Buffer.from("mif1heic"),
  ]);
  assert.equal(formato.detectarFormato(bytes), "heif");
});

test("ftyp_so_le_as_marcas_dentro_da_caixa", () => {
  // tamanho da caixa 16: a marca avif depois dela não conta
  const bytes = Buffer.concat([
    Buffer.from([0, 0, 0, 0x10]),
    Buffer.from("ftypisom"),
    Buffer.alloc(4),
    Buffer.from("avif"),
  ]);
  assert.equal(formato.detectarFormato(bytes), "desconhecido");
});
