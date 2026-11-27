/**
 * Guard do harness de caracterização (T011). Carregar ANTES de qualquer código legado.
 *
 * 1. `require("mssql")` resolve sempre para ./fake-mssql.cjs (o legado tem connection strings de produção).
 * 2. Sockets, TLS e fetch só para o loopback.
 * 3. `assertRealDriverNotLoaded()` falha se o mssql/tedious reais aparecerem no cache de módulos.
 */
const Module = require("node:module");
const net = require("node:net");
const tls = require("node:tls");
const path = require("node:path");

const FAKE = path.join(__dirname, "fake-mssql.cjs");

class NetworkGuardError extends Error {
  constructor(destino) {
    super(`Guard de rede (harness): conexão para "${destino}" bloqueada; só loopback é permitido.`);
    this.name = "NetworkGuardError";
  }
}

function isLoopbackHost(host) {
  if (host === undefined || host === null || host === "") return true;
  const h = String(host).toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
  return (
    h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h) || /^::ffff:127(\.\d{1,3}){3}$/.test(h)
  );
}

function checkConnect(args) {
  const [first, second] = args;
  let host;
  let port;
  if (typeof first === "object" && first !== null) {
    if (typeof first.path === "string") return;
    host = first.host;
    port = first.port;
  } else if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    port = first;
    host = typeof second === "string" ? second : undefined;
  } else if (typeof first === "string") {
    return;
  }
  if (!isLoopbackHost(host)) throw new NetworkGuardError(`${host}:${port}`);
}

if (!global.__royceHarnessGuard) {
  global.__royceHarnessGuard = true;

  const resolve = Module._resolveFilename;
  Module._resolveFilename = function guardedResolve(request, ...rest) {
    if (request === "mssql" || request.startsWith("mssql/") || request === "tedious") return FAKE;
    return resolve.call(this, request, ...rest);
  };

  const socketConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(...args) {
    checkConnect(args);
    return socketConnect.apply(this, args);
  };
  for (const nome of ["connect", "createConnection"]) {
    const original = net[nome];
    net[nome] = (...args) => {
      checkConnect(args);
      return original.apply(net, args);
    };
  }
  const tlsConnect = tls.connect;
  tls.connect = (...args) => {
    checkConnect(args);
    return tlsConnect.apply(tls, args);
  };
  const originalFetch = global.fetch;
  global.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!isLoopbackHost(url.hostname)) return Promise.reject(new NetworkGuardError(url.host));
    return originalFetch(input, init);
  };
}

function assertRealDriverNotLoaded() {
  const reais = Object.keys(require.cache).filter((k) =>
    /[\\/]node_modules[\\/](mssql|tedious)[\\/]/.test(k),
  );
  if (reais.length > 0) throw new Error(`Driver real carregado no harness: ${reais[0]}`);
}

module.exports = { NetworkGuardError, isLoopbackHost, assertRealDriverNotLoaded };
