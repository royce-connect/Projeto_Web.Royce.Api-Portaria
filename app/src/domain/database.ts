/** Alias lógico de cada banco do ERP; host/banco reais vêm da configuração. */
export const DATABASE_ALIASES = ["manbrape", "royce", "royceCtg", "ds"] as const;
export type DatabaseAlias = (typeof DATABASE_ALIASES)[number];
