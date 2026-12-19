import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";

const read = (path) => readFile(path, "utf8");
const { outputFiles } = await build({
  entryPoints: ["web/app.tsx"],
  bundle: true,
  write: false,
  outdir: "dist",
  minify: true,
  loader: { ".skew": "text", ".woff2": "dataurl" },
  target: "es2022",
  legalComments: "inline",
});
const output = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
const licenses = await Promise.all(
  [
    "preact",
    "lucide-preact",
    "@fontsource-variable/geist",
    "@fontsource-variable/geist-mono",
  ].map(
    async (pkg) =>
      pkg + "\n" + (await read("node_modules/" + pkg + "/LICENSE")),
  ),
);
const html = (await read("web/index.html"))
  .replace("/*CSS*/", () => output(".css"))
  .replace("/*JS*/", () => output(".js"))
  .replace("LICENSES", () => licenses.join("\n").replaceAll("--", "—"));
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);
console.log(
  "Built dist/index.html (" +
    Math.ceil(Buffer.byteLength(html) / 1024) +
    " KiB)",
);
if (process.argv.includes("--serve")) {
  createServer((req, res) => {
    if (req.url !== "/" && req.url !== "/index.html") {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      })
      .end(html);
  }).listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
}
