import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

export function designExport() {
  return {
    name: 'local-design-export',
    configureServer(server) {
      server.middlewares.use('/save-design', async (req, res) => {
        const name = new URL(req.url, 'http://localhost').searchParams.get('name')
        if (req.method !== 'POST' || !name?.endsWith('.svg') || !/^[a-z0-9-]+$/.test(name.slice(0,-4))) {
          res.statusCode = 400; res.end(); return
        }
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        const dir = path.resolve('figma-boards')
        await mkdir(dir, { recursive: true })
        await writeFile(path.join(dir, name), Buffer.concat(chunks))
        res.end('saved')
      })
    },
  }
}
