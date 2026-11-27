/**
 * Rotas do legado sem diferenciar caixa e com uma barra final opcional (T036; FR-002; research T-06).
 * Reproduz o roteador do Express 4 (caseSensitive=false, strict=false): não decodifica %xx nem colapsa //.
 */
export const ROTAS_LEGADAS = [
  "/PedirDocumento",
  "/Documento",
  "/DadosDoc",
  "/InserirDocumento",
  "/Saida",
  "/Portaria",
  "/nf/nota",
  "/ds/nf/nota",
  "/separacao/pedidos",
  "/separacao/pedidos/item",
  "/UptimeRobot",
] as const;

export type RotaLegada = (typeof ROTAS_LEGADAS)[number];

const POR_CHAVE = new Map<string, RotaLegada>(ROTAS_LEGADAS.map((r) => [r.toLowerCase(), r]));

export function canonicalizePath(pathname: string): RotaLegada | undefined {
  const semBarra = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return POR_CHAVE.get(semBarra.toLowerCase());
}
