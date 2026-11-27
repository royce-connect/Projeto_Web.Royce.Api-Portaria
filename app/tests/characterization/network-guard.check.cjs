/** T011: guard do harness (Node) — mssql sempre falso e nenhum socket fora do loopback. */
require("./network-guard.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const tls = require("node:tls");
const guard = require("./network-guard.cjs");

test("require_mssql_devolve_o_falso", () => {
  assert.equal(require("mssql").__isFake, true);
});

test("mssql_real_e_tedious_nunca_carregados", () => {
  require("mssql");
  assert.doesNotThrow(() => guard.assertRealDriverNotLoaded());
});

test("net_e_tls_para_fora_do_loopback_sao_bloqueados", () => {
  assert.throws(() => net.connect({ host: "203.0.113.10", port: 1433 }), guard.NetworkGuardError);
  assert.throws(() => net.connect(1433, "203.0.113.10"), guard.NetworkGuardError);
  assert.throws(() => tls.connect({ host: "203.0.113.10", port: 443 }), guard.NetworkGuardError);
});

test("fetch_para_fora_do_loopback_e_bloqueado", async () => {
  await assert.rejects(fetch("http://203.0.113.10/"), guard.NetworkGuardError);
});

test("loopback_permitido", async () => {
  const server = net.createServer((s) => s.end());
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  await new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => {
      s.end();
      resolve();
    });
    s.on("error", reject);
  });
  server.close();
});
