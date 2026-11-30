/**
 * Spec 002, T013: entrada do envio tratado — base64 estrito (corrige R-06), validação do documento
 * (corrige R-14 no envio tratado) e montagem da descrição gravada.
 * Oráculo: specs/002-formato-webp/contracts/post-inserirdocumento.md, passos 2, 3 e 8.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const entrada = require(path.resolve(__dirname, "..", "..", "..", "src", "imagem", "entrada.js"));

const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49]);
const B64 = BYTES.toString("base64"); // "/9j/4AAQSkZJ"

// ---------- base64 estrito ----------

test("base64_valido_devolve_os_bytes_exatos", () => {
  assert.deepEqual(entrada.decodificaBase64Estrito(B64), BYTES);
});

test("base64_com_prefixo_data_uri_e_aceito", () => {
  assert.deepEqual(entrada.decodificaBase64Estrito(`data:image/jpeg;base64,${B64}`), BYTES);
});

test("base64_com_quebras_de_linha_crlf_e_lf_e_aceito", () => {
  assert.deepEqual(
    entrada.decodificaBase64Estrito(`${B64.slice(0, 4)}\r\n${B64.slice(4, 8)}\n${B64.slice(8)}`),
    BYTES,
  );
});

test("base64_sem_padding_e_aceito", () => {
  const dois = Buffer.from([1, 2]); // "AQI="
  assert.deepEqual(entrada.decodificaBase64Estrito("AQI"), dois);
  assert.deepEqual(entrada.decodificaBase64Estrito("AQI="), dois);
});

test("base64_invalido_devolve_null", () => {
  const invalidos = [
    "",
    "   ",
    "/9j/4AAQ$kZJ", // caractere fora do alfabeto
    "/9j/4AAQ SkZJ", // espaço no meio
    "QQ=A", // padding no meio
    "QUJD=", // padding sobrando
    "Q", // tamanho impossível
    "-_8", // alfabeto URL-safe não é o padrão
    "data:image/jpeg;base64,", // só o prefixo
  ];
  for (const texto of invalidos)
    assert.equal(entrada.decodificaBase64Estrito(texto), null, JSON.stringify(texto));
});

test("base64_que_nao_e_texto_devolve_null", () => {
  for (const valor of [null, undefined, 123, {}, ["a"]])
    assert.equal(entrada.decodificaBase64Estrito(valor), null);
});

// ---------- documento ----------

test("documento_valido_volta_sem_espacos_nas_pontas", () => {
  assert.deepEqual(entrada.validaDocumento(" 12345678900 "), { documento: "12345678900" });
  assert.deepEqual(entrada.validaDocumento("D'Ávila José"), { documento: "D'Ávila José" });
  assert.deepEqual(entrada.validaDocumento(12345678900), { documento: "12345678900" });
});

test("documento_com_14_caracteres_passa_e_com_15_e_recusado", () => {
  assert.deepEqual(entrada.validaDocumento("12345678901234"), { documento: "12345678901234" });
  assert.deepEqual(entrada.validaDocumento("123456789012345"), {
    erro: "Documento com mais de 14 caracteres.",
  });
});

test("documento_vazio_ou_ausente_e_recusado", () => {
  for (const valor of [undefined, null, "", "   "])
    assert.deepEqual(entrada.validaDocumento(valor), { erro: "Informe o documento." }, String(valor));
});

test("documento_com_dois_pontos_ou_barra_invertida_e_recusado", () => {
  for (const valor of ["123:456", "123\\456"])
    assert.deepEqual(entrada.validaDocumento(valor), { erro: "Documento com caractere inválido." });
});

test("documento_que_nao_e_texto_nem_numero_e_recusado", () => {
  // Revisão QA, achado 7: true virava "true", ["A","B"] virava "A,B", objeto virava "[object Object]"
  for (const valor of [true, false, ["A", "B"], {}, { a: 1 }, Number.NaN, Number.POSITIVE_INFINITY])
    assert.deepEqual(entrada.validaDocumento(valor), { erro: "Informe o documento." }, String(valor));
});

test("documento_com_caractere_de_controle_e_recusado", () => {
  for (const valor of ["12\n34", "12\r34", "12\t34", "12\u000034", "12\u007f34"])
    assert.deepEqual(
      entrada.validaDocumento(valor),
      { erro: "Documento com caractere inválido." },
      JSON.stringify(valor),
    );
});

// ---------- descrição ----------

test("descricao_e_o_documento_com_a_extensao_gravada", () => {
  assert.equal(entrada.montaDescricao("12345678900", "webp"), "12345678900.webp");
  assert.equal(entrada.montaDescricao("12345678900", "jpg"), "12345678900.jpg");
});

test("documento_com_pontos_nao_e_cortado_como_se_fosse_extensao", () => {
  // O MontaDescricao do Storage corta no último ponto (nome de arquivo). Na portaria o nome é o documento.
  assert.equal(entrada.montaDescricao("12.345.678-9", "webp"), "12.345.678-9.webp");
});

test("descricao_longa_e_cortada_mantendo_a_extensao_em_100_caracteres", () => {
  const d = entrada.montaDescricao("x".repeat(120), "webp");
  assert.equal(d.length, 100);
  assert.ok(d.endsWith(".webp"));
});
