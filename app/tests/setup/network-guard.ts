/**
 * Guard de rede carregado antes de todo teste (bunfig.toml → [test] preload).
 *
 * Constituição, princípio I: os únicos bancos existentes são de produção. Qualquer conexão de teste fora
 * do loopback é um defeito, então o guard derruba a tentativa antes de tocar a rede. Cobre os caminhos
 * usados por drivers e clientes HTTP: net.Socket#connect (tedious/mssql), tls.connect, fetch e Bun.connect.
 * Conexões por caminho local (named pipe/unix socket, ex.: Docker) são permitidas.
 */
import net from "node:net";
import tls from "node:tls";

export class NetworkGuardError extends Error {
  override readonly name = "NetworkGuardError";

  constructor(destino: string) {
    super(
      `Guard de rede: conexão para "${destino}" bloqueada. Testes só podem acessar o loopback ` +
        "(127.0.0.1, ::1, localhost). Ver constituição, princípio I (trava de banco).",
    );
  }
}

const INSTALADO = Symbol.for("royce.networkGuard.installed");

export function isNetworkGuardInstalled(): boolean {
  return (globalThis as Record<symbol, unknown>)[INSTALADO] === true;
}

export function isLoopbackHost(host: string | undefined): boolean {
  if (host === undefined || host === "") return true;
  const h = host.toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
  return (
    h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h) || /^::ffff:127(\.\d{1,3}){3}$/.test(h)
  );
}

type ConnectTarget = { kind: "path" } | { kind: "host"; host: string | undefined; port: unknown };

/** Interpreta os argumentos aceitos por net.Socket#connect / net.connect / tls.connect. */
export function connectTarget(args: readonly unknown[]): ConnectTarget {
  const [first, second] = args;
  if (typeof first === "object" && first !== null) {
    const opts = first as { path?: unknown; host?: unknown; port?: unknown };
    if (typeof opts.path === "string") return { kind: "path" };
    return { kind: "host", host: typeof opts.host === "string" ? opts.host : undefined, port: opts.port };
  }
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    return { kind: "host", host: typeof second === "string" ? second : undefined, port: first };
  }
  if (typeof first === "string") return { kind: "path" };
  return { kind: "host", host: undefined, port: undefined };
}

function checkConnect(args: readonly unknown[]): void {
  const alvo = connectTarget(args);
  if (alvo.kind === "path") return;
  if (!isLoopbackHost(alvo.host)) throw new NetworkGuardError(`${alvo.host}:${String(alvo.port)}`);
}

function urlOf(input: unknown): URL | undefined {
  try {
    if (input instanceof Request) return new URL(input.url);
    if (input instanceof URL) return input;
    if (typeof input === "string") return new URL(input);
  } catch {
    return undefined;
  }
  return undefined;
}

function install(): void {
  if (isNetworkGuardInstalled()) return;

  const ambiente = process.env["APP_ENV"];
  if (ambiente === undefined || ambiente === "") process.env["APP_ENV"] = "test";
  else if (ambiente !== "test") {
    throw new Error(`Guard de rede: testes exigem APP_ENV=test (recebido "${ambiente}").`);
  }

  const socketConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(this: net.Socket, ...args: unknown[]) {
    checkConnect(args);
    return Reflect.apply(socketConnect, this, args) as net.Socket;
  } as typeof net.Socket.prototype.connect;

  for (const nome of ["connect", "createConnection"] as const) {
    const original = net[nome];
    Object.defineProperty(net, nome, {
      configurable: true,
      writable: true,
      value: (...args: unknown[]) => {
        checkConnect(args);
        return Reflect.apply(original, net, args);
      },
    });
  }

  const tlsConnect = tls.connect;
  Object.defineProperty(tls, "connect", {
    configurable: true,
    writable: true,
    value: (...args: unknown[]) => {
      checkConnect(args);
      return Reflect.apply(tlsConnect, tls, args);
    },
  });

  const originalFetch = globalThis.fetch;
  const guardedFetch = ((input: unknown, init?: RequestInit) => {
    const url = urlOf(input);
    if (url !== undefined && (url.protocol === "http:" || url.protocol === "https:")) {
      if (!isLoopbackHost(url.hostname)) return Promise.reject(new NetworkGuardError(url.host));
    }
    return originalFetch(input as Parameters<typeof fetch>[0], init);
  }) as typeof fetch;
  Object.assign(guardedFetch, originalFetch);
  globalThis.fetch = guardedFetch;

  // Bun.connect é gravável mas não configurável: atribuição direta (defineProperty lança).
  const bunConnect = Bun.connect;
  const guardedBunConnect = (options: { hostname?: string; unix?: string; port?: number }) => {
    if (options.unix === undefined && !isLoopbackHost(options.hostname)) {
      return Promise.reject(new NetworkGuardError(`${options.hostname}:${String(options.port)}`));
    }
    return Reflect.apply(bunConnect, Bun, [options]);
  };
  (Bun as { connect: unknown }).connect = guardedBunConnect;

  (globalThis as Record<symbol, unknown>)[INSTALADO] = true;
}

install();
