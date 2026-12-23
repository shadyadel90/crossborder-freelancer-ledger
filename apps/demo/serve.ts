import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 4173);
const page = new URL("./dist/index.html", import.meta.url);
createServer(async (_request, response) => {
  try {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(await readFile(page));
  } catch {
    response.writeHead(500, { "content-type": "text/plain" }).end("Run npm run demo:build first");
  }
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
