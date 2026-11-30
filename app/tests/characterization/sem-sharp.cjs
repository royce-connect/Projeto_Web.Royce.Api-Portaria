/**
 * Preload de teste (spec 002, revisão QA achado 1): simula o `sharp` indisponível na plataforma
 * (binário nativo ausente, Node incompatível). Só a dependência externa falha; o código do projeto é real.
 */
const Module = require("node:module");

const resolverOriginal = Module._resolveFilename;
Module._resolveFilename = function resolver(pedido, ...resto) {
  if (pedido === "sharp" || /[\\/]node_modules[\\/]sharp[\\/]/.test(pedido))
    throw new Error("Could not load the sharp module using the linux-x64 runtime (simulado no teste)");
  return resolverOriginal.call(this, pedido, ...resto);
};
