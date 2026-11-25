# Contrato interno: ProcedureGateway

A única fronteira de I/O do sistema. Todo o resto é testável sem banco.

```ts
type DatabaseAlias = "manbrape" | "royce" | "royceCtg" | "ds";
type SqlParamType = "varchar" | "int" | "image";

type ParamValue<T extends SqlParamType> =
  T extends "varchar" ? string | null :
  T extends "int" ? number | null :
  Uint8Array | null;

interface ProcedureDescriptor<P extends Record<string, SqlParamType>, Row> {
  readonly database: DatabaseAlias;
  readonly name: string;
  readonly params: P;
  readonly _row?: Row; // marcador de tipo, nunca preenchido
}

type ParamsOf<D> = D extends ProcedureDescriptor<infer P, unknown>
  ? { readonly [K in keyof P]: ParamValue<P[K]> } : never;

type GatewayError =
  | { kind: "ProcedureFailed"; message: string; number: number }
  | { kind: "DatabaseUnavailable"; database: DatabaseAlias; reason: "connect" | "login" | "timeout" | "cancelled" | "closed" };

interface ProcedureGateway {
  execute<D extends ProcedureDescriptor<any, any>>(
    descriptor: D,
    params: ParamsOf<D>,
    options?: { signal?: AbortSignal },
  ): Promise<Result<RowOf<D>[], GatewayError>>;
  health(): Promise<Record<DatabaseAlias, "up" | "down">>;
  close(): Promise<void>;
}
```

(`any` aparece só no constraint genérico do contrato; no código, usar `ProcedureDescriptor<Record<string,
SqlParamType>, unknown>` para não violar o lint.)

## Garantias obrigatórias (testadas em ambas as implementações quando aplicável)

1. `params` precisa ter **exatamente** as chaves do descritor (erro de compilação se faltar ou sobrar).
2. O valor vai como parâmetro tipado (`sql.VarChar`, `sql.Int`, `sql.Image`), nunca interpolado em SQL.
3. Devolve só o **primeiro** result set; zero linhas → `ok([])`.
4. Nunca lança para erro esperado; `throw` só em bug.
5. Concorrência: chamadas simultâneas para o mesmo banco ou bancos diferentes não interferem (um pool por
   alias, criado sob demanda com single-flight).
6. Timeout (`DB_REQUEST_TIMEOUT_MS`) e `signal` abortado cancelam a requisição e devolvem
   `DatabaseUnavailable` com `reason` correspondente.
7. Nenhum log ou erro carrega host, usuário ou senha.

## FakeProcedureGateway

- Construído com um mapa `procedure → handler(params) → Result` ou fixtures JSON (`DB_FAKE_FIXTURES`).
- Grava cada chamada (`calls: { name, database, params }[]`) para asserções exatas.
- Suporta atraso configurável e falhas programadas (para testes de concorrência, timeout e regressão).
- Recusado pela config quando `APP_ENV=production`.

## Fake do legado (`mssql` falso, harness de caracterização)

Imita só a superfície que o legado usa: `connect(connStr) → pool`, `pool.request().input(nome, tipo,
valor).execute(proc) → { recordset }`, `close()`, tipos `VarChar/Int/Image`, e erros com o mesmo formato
(`originalError.info.message`, string, objeto). Grava `database` extraído da connection string, nunca o
restante dela.
