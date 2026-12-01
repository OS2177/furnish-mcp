// Local server for the catalogue: node scripts/dev.ts (port 4100). Same handler Vercel runs.
import { createServer } from 'node:http'
import { GET } from '../src/handler.ts'
const port = Number(process.env.PORT ?? 4100)
createServer(async (req, res) => {
  const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
  const r = await GET(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as any, body: chunks.length ? Buffer.concat(chunks) : undefined }))
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()))
}).listen(port, () => console.log(`catalog on http://localhost:${port}`))
