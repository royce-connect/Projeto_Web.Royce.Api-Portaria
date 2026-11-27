/**
 * Gateway falso (T026; contracts/procedure-gateway.md). Usado por testes, e2e e desenvolvimento local.
 * Nunca abre conexão; recusado em produção (createFakeGateway).
 */
import type {
  DatabaseHealth,
  ExecuteOptions,
  GatewayError,
  ParamsOf,
  ProcedureDescriptor,
  ProcedureGateway,
  Row,
  RowOf,
} from "../../application/ports/procedure-gateway.ts";
import { DATABASE_ALIASES, type DatabaseAlias } from "../../domain/database.ts";
import { err, ok, type Result } from "../../domain/result.ts";
import { decodeTagged } from "./tagged-json.ts";

export type FakeParams = Readonly<Record<string, string | number | Uint8Array | null>>;

export type FakeBehavior =
  | { readonly rows: readonly Row[]; readonly delayMs?: number }
  | { readonly error: GatewayError; readonly delayMs?: number }
  | { readonly throws: unknown; readonly delayMs?: number };

export type FakeHandler = FakeBehavior | ((params: FakeParams) => FakeBehavior);

export type FakeCall = {
  readonly database: DatabaseAlias;
  readonly name: string;
  readonly params: FakeParams;
};

export type FakeOptions = {
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly down?: readonly DatabaseAlias[];
};

class Cancelado extends Error {}

function dormir(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Cancelado());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new Cancelado());
      },
      { once: true },
    );
  });
}

export class FakeProcedureGateway implements ProcedureGateway {
  readonly calls: FakeCall[] = [];
  private readonly handlers: Map<string, FakeHandler>;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly down: Set<DatabaseAlias>;
  private fechado = false;

  constructor(handlers: Readonly<Record<string, FakeHandler>>, options: FakeOptions = {}) {
    this.handlers = new Map(Object.entries(handlers));
    this.sleep = options.sleep ?? dormir;
    this.down = new Set(options.down ?? []);
  }

  setBehavior(procedure: string, handler: FakeHandler): void {
    this.handlers.set(procedure, handler);
  }

  async execute<D extends ProcedureDescriptor>(
    descriptor: D,
    params: ParamsOf<D>,
    options: ExecuteOptions = {},
  ): Promise<Result<RowOf<D>[], GatewayError>> {
    const { database, name } = descriptor;
    const indisponivel = (reason: "connect" | "cancelled" | "closed") =>
      err({ kind: "DatabaseUnavailable", database, reason }) as Result<RowOf<D>[], GatewayError>;

    this.calls.push({ database, name, params: params as FakeParams });
    if (this.fechado) return indisponivel("closed");
    if (options.signal?.aborted) return indisponivel("cancelled");
    if (this.down.has(database)) return indisponivel("connect");

    const handler = this.handlers.get(name);
    if (handler === undefined) throw new Error(`FakeProcedureGateway: nenhum comportamento para "${name}"`);
    const comportamento = typeof handler === "function" ? handler(params as FakeParams) : handler;

    if (comportamento.delayMs !== undefined && comportamento.delayMs > 0) {
      try {
        await this.sleep(comportamento.delayMs, options.signal);
      } catch (e) {
        if (e instanceof Cancelado) return indisponivel("cancelled");
        throw e;
      }
      if (options.signal?.aborted) return indisponivel("cancelled");
    }

    if ("throws" in comportamento) throw comportamento.throws;
    if ("error" in comportamento) return err(comportamento.error);
    return ok(comportamento.rows as RowOf<D>[]);
  }

  async health(): Promise<DatabaseHealth> {
    const saude = Object.fromEntries(
      DATABASE_ALIASES.map((a) => [a, this.fechado || this.down.has(a) ? "down" : "up"]),
    ) as Record<DatabaseAlias, "up" | "down">;
    return saude;
  }

  async close(): Promise<void> {
    this.fechado = true;
  }
}

type FixtureError = { kind?: unknown; message?: unknown; code?: unknown };

function comportamentoDaFixture(nome: string, valor: unknown): FakeBehavior {
  const v = (valor ?? {}) as { rows?: unknown; error?: FixtureError };
  if (Array.isArray(v.rows)) return { rows: decodeTagged(v.rows) as Row[] };
  const e = v.error;
  if (e !== undefined) {
    const mensagem = typeof e.message === "string" ? e.message : "";
    if (e.kind === "procedure" || e.kind === "texto") {
      return { error: { kind: "ProcedureFailed", message: mensagem, number: 50000 } };
    }
    if (e.kind === "semOriginal") {
      return {
        throws: Object.assign(new Error(mensagem), { code: typeof e.code === "string" ? e.code : undefined }),
      };
    }
  }
  throw new Error(`fixture inválida para "${nome}"`);
}

/** Cria o falso a partir do formato `db` dos cenários (ou DB_FAKE_FIXTURES). */
export function createFakeGateway(
  env: string,
  fixtures: Readonly<Record<string, unknown>>,
): FakeProcedureGateway {
  if (env === "production") throw new Error("FakeProcedureGateway não pode ser usado em produção");
  const handlers: Record<string, FakeBehavior> = {};
  let down: DatabaseAlias[] = [];
  for (const [nome, valor] of Object.entries(fixtures)) {
    if (nome === "$connect") {
      down = [...DATABASE_ALIASES];
      continue;
    }
    handlers[nome] = comportamentoDaFixture(nome, valor);
  }
  return new FakeProcedureGateway(handlers, { down });
}
