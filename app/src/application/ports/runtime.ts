/** Fontes não determinísticas injetáveis (relógio e IDs), para testes determinísticos. */
export type Clock = () => number;
export type IdGenerator = () => string;

export const systemClock: Clock = () => Date.now();
export const randomId: IdGenerator = () => crypto.randomUUID();
