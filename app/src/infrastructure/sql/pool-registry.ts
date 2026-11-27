/**
 * Um pool de conexão por banco, criado sob demanda (T030; correção estrutural do R-03).
 *
 * O legado usava o pool GLOBAL do mssql, abrindo e fechando a cada requisição: requisições simultâneas
 * fechavam a conexão umas das outras e bancos diferentes disputavam o mesmo objeto. Aqui:
 * - cada alias tem o seu pool; nunca compartilhado;
 * - single-flight: chamadas simultâneas esperam a mesma conexão;
 * - falha de conexão não fica em cache (o pool que falhou é fechado e a próxima chamada tenta de novo);
 * - erro emitido por um pool conectado o descarta, sem afetar os outros bancos;
 * - closeAll fecha tudo, inclusive conexões que terminarem depois.
 */
import { DATABASE_ALIASES, type DatabaseAlias } from "../../domain/database.ts";

export interface PoolLike {
  connect(): Promise<unknown>;
  close(): Promise<unknown>;
  on(event: "error", listener: (e: unknown) => void): unknown;
}

const fecharSemFalhar = (pool: PoolLike) => pool.close().catch(() => undefined);

export class PoolRegistry<P extends PoolLike = PoolLike> {
  private readonly prontos = new Map<DatabaseAlias, P>();
  private readonly conectando = new Map<DatabaseAlias, Promise<P>>();
  private fechado = false;

  constructor(private readonly criar: (alias: DatabaseAlias) => P) {}

  get(alias: DatabaseAlias): Promise<P> {
    if (this.fechado) return Promise.reject(new Error("PoolRegistry fechado"));
    const pronto = this.prontos.get(alias);
    if (pronto !== undefined) return Promise.resolve(pronto);
    const emAndamento = this.conectando.get(alias);
    if (emAndamento !== undefined) return emAndamento;

    const promessa = this.conectar(alias);
    this.conectando.set(alias, promessa);
    promessa.then(
      () => this.conectando.delete(alias),
      () => this.conectando.delete(alias),
    );
    return promessa;
  }

  connected(): Record<DatabaseAlias, boolean> {
    return Object.fromEntries(DATABASE_ALIASES.map((a) => [a, this.prontos.has(a)])) as Record<
      DatabaseAlias,
      boolean
    >;
  }

  async closeAll(): Promise<void> {
    this.fechado = true;
    const pools = [...this.prontos.values()];
    this.prontos.clear();
    await Promise.all(pools.map(fecharSemFalhar));
    await Promise.allSettled([...this.conectando.values()]);
  }

  private async conectar(alias: DatabaseAlias): Promise<P> {
    const pool = this.criar(alias);
    try {
      await pool.connect();
    } catch (e) {
      await fecharSemFalhar(pool);
      throw e;
    }
    if (this.fechado) {
      await fecharSemFalhar(pool);
      throw new Error("PoolRegistry fechado");
    }
    pool.on("error", () => this.descartar(alias, pool));
    this.prontos.set(alias, pool);
    return pool;
  }

  private descartar(alias: DatabaseAlias, pool: P): void {
    if (this.prontos.get(alias) !== pool) return;
    this.prontos.delete(alias);
    void fecharSemFalhar(pool);
  }
}
