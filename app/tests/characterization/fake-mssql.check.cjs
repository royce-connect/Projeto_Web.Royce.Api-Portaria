/**
 * T010: o mssql falso imita só a superfície usada pelo legado e grava as chamadas sem credenciais.
 * Roda com `node --test` (o legado é Node/CommonJS).
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fake = require("./fake-mssql.cjs");

const CONN = [
  "Server=203.0.113.10,1822;Database=banco_teste;User Id=",
  "usuario_x",
  ";Password=",
  "senha_x",
  ";",
].join("");

beforeEach(() => fake.__reset());

test("connect_request_input_execute_devolve_recordset_configurado", async () => {
  fake.__setHandler("Sc_Proc_X", (inputs) => ({ recordset: [{ eco: inputs.V_A.value }] }));
  const pool = await fake.connect(CONN);
  const result = await pool.request().input("V_A", fake.VarChar, "olá").execute("Sc_Proc_X");
  assert.deepEqual(result.recordset, [{ eco: "olá" }]);
});

test("grava_banco_procedure_e_parametros_com_tipo", async () => {
  fake.__setHandler("Sc_Proc_X", () => ({ recordset: [] }));
  const pool = await fake.connect(CONN);
  await pool
    .request()
    .input("V_A", fake.VarChar, "a")
    .input("V_B", fake.Int, "10")
    .input("V_C", fake.Image, null)
    .execute("Sc_Proc_X");
  assert.deepEqual(fake.__calls(), [
    {
      database: "banco_teste",
      procedure: "Sc_Proc_X",
      inputs: [
        { name: "V_A", type: "VarChar", value: "a" },
        { name: "V_B", type: "Int", value: "10" },
        { name: "V_C", type: "Image", value: null },
      ],
    },
  ]);
});

test("nunca_grava_usuario_nem_senha_da_connection_string", async () => {
  fake.__setHandler("Sc_Proc_X", () => ({ recordset: [] }));
  const pool = await fake.connect(CONN);
  await pool.request().execute("Sc_Proc_X");
  const gravado = JSON.stringify(fake.__calls());
  assert.ok(!gravado.includes("usuario_x"));
  assert.ok(!gravado.includes("senha_x"));
  assert.ok(!gravado.includes("203.0.113.10"));
});

test("buffer_de_parametro_image_e_gravado_em_base64", async () => {
  fake.__setHandler("Sc_Proc_X", () => ({ recordset: [] }));
  const pool = await fake.connect(CONN);
  await pool
    .request()
    .input("V_C", fake.Image, Buffer.from([1, 2, 255]))
    .execute("Sc_Proc_X");
  assert.deepEqual(fake.__calls()[0].inputs[0], { name: "V_C", type: "Image", value: { base64: "AQL/" } });
});

test("buffer_grande_e_gravado_como_tamanho_hash_e_inicio", async () => {
  // Spec 002: fotos tratadas têm centenas de KB; o golden guarda um resumo verificável, não o base64 inteiro
  fake.__setHandler("Sc_Proc_X", () => ({ recordset: [] }));
  const grande = Buffer.alloc(4097, 0xab);
  grande.write("RIFF", 0, "latin1");
  const pool = await fake.connect(CONN);
  await pool.request().input("V_C", fake.Image, grande).execute("Sc_Proc_X");
  const { createHash } = require("node:crypto");
  assert.deepEqual(fake.__calls()[0].inputs[0].value, {
    bytes: 4097,
    sha256: createHash("sha256").update(grande).digest("hex"),
    inicioHex: grande.subarray(0, 16).toString("hex"),
  });
});

test("buffer_de_ate_4096_bytes_continua_em_base64", async () => {
  fake.__setHandler("Sc_Proc_X", () => ({ recordset: [] }));
  const limite = Buffer.alloc(4096, 1);
  const pool = await fake.connect(CONN);
  await pool.request().input("V_C", fake.Image, limite).execute("Sc_Proc_X");
  assert.deepEqual(fake.__calls()[0].inputs[0].value, { base64: limite.toString("base64") });
});

test("reproduz_os_tres_formatos_de_erro_do_legado", async () => {
  const pool = await fake.connect(CONN);
  fake.__setHandler("P1", () => fake.erroTexto("falha em texto"));
  await assert.rejects(pool.request().execute("P1"), (e) => e === "falha em texto");

  fake.__setHandler("P2", () => fake.erroDeProcedure("Crachá inválido"));
  await assert.rejects(
    pool.request().execute("P2"),
    (e) => e.originalError.info.message === "Crachá inválido",
  );

  fake.__setHandler("P3", () => fake.erroSemOriginal("EPARAM", "Validation failed"));
  await assert.rejects(
    pool.request().execute("P3"),
    (e) => e.originalError === undefined && e.code === "EPARAM",
  );
});

test("falha_de_conexao_sem_info_imita_erro_que_derrubava_o_legado", async () => {
  fake.__failConnect(fake.erroConexaoSemInfo());
  await assert.rejects(
    fake.connect(CONN),
    (e) => e.originalError !== undefined && e.originalError.info === undefined,
  );
});

test("procedure_sem_handler_rejeita_com_mensagem_clara", async () => {
  const pool = await fake.connect(CONN);
  await assert.rejects(
    pool.request().execute("Sem_Handler"),
    /fake-mssql: nenhum handler para "Sem_Handler"/,
  );
});

test("registra_cada_abertura_de_conexao_so_com_o_nome_do_banco", async () => {
  await fake.connect(CONN);
  await fake.connect(CONN);
  assert.deepEqual(fake.__connects(), ["banco_teste", "banco_teste"]);
});

test("close_e_idempotente", async () => {
  await fake.connect(CONN);
  await fake.close();
  await fake.close();
});
