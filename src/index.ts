import { handleRequest } from "./http";

const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT має бути номером порту від 1 до 65535");
}

Bun.serve({ port, hostname: "0.0.0.0", fetch: handleRequest });
console.log(`HTTP API слухає порт ${port}`);
