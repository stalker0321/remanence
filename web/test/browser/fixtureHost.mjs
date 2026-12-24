// Shared isolated production-bundled fixture host, no production routes or bypasses.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, extname } from 'node:path'
import { tmpdir } from 'node:os'

// Like Caddy in production: app pages (/scan, /c, /me, /<nick>) get the document.
const appPage = (name) => /^\/(?:c|me|gift|scan|create|account|settings|history|@?[A-Za-z0-9_.]{3,30})\/?$/.test(name) && !/\.(?:js|mjs|css|html|wasm|otf|svg|png|json|webmanifest)$/.test(name)

export async function fixtureHost(webDir, proof, entry, options = {}) {
  const web = resolve(webDir)
  await mkdir(proof, { recursive: true })
  const work = await mkdtemp(join(tmpdir(), 't362-browser-'))
  const requireTool = createRequire(process.env.BROWSER_SMOKE_PACKAGE ?? '/srv/remanence/tools/browser-smoke/package.json')
  const { chromium } = requireTool('playwright-core')
  const executable = process.env.BROWSER_SMOKE_CHROMIUM ?? '/srv/remanence/cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell'
  const executableSha256 = createHash('sha256').update(await readFile(executable)).digest('hex')
  assert.equal(executableSha256, '4fa61f0ba0b4f89b7bec242c32ca16d3bccf69dbfef0651924a9ba8fede5f9d6')
  await writeFile(join(work, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><script type="module" src="./entry.ts"></script></body></html>')
  await writeFile(join(work, 'entry.ts'), [
    // Languages are fetched one by one in the app; a page may switch at any moment, so bring them first.
    `import { loadAllLanguages } from ${JSON.stringify(join(web, 'src/i18n/catalog'))}`,
    'await loadAllLanguages()',
    `await import(${JSON.stringify(join(web, 'test/browser', entry))})`,
  ].join('\n'))
  await writeFile(join(work, 'config.mjs'), `import react from ${JSON.stringify(requireTool.resolve('@vitejs/plugin-react', { paths: [web] }))};export default {root:${JSON.stringify(work)},plugins:[react()],build:{outDir:${JSON.stringify(join(work, 'dist'))}}}`)
  const built = spawnSync('npx', ['vite', 'build', '--config', join(work, 'config.mjs')], { cwd: web, encoding: 'utf8' })
  await writeFile(join(proof, 'build.log'), (built.stdout || '') + (built.stderr || ''))
  assert.equal(built.status, 0)
  const server = createServer(async (req, res) => {
    if (options.handle && await options.handle(req, res)) return
    const name = new URL(req.url, 'http://fixture.invalid').pathname
    const file = name.startsWith('/fonts/') || name.startsWith('/opencv/') || name.startsWith('/frozen-matcher/') ? join(web, 'public', name) : join(work, 'dist', name === '/' || appPage(name) ? 'index.html' : name)
    try {
      const bytes = await readFile(file)
      res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.otf': 'font/otf' }[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(bytes)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const browser = await chromium.launch({ executablePath: executable, headless: true })
  return {
    browser, executableSha256, url: `http://127.0.0.1:${server.address().port}/`,
    async close() { await browser.close(); await new Promise((ok) => server.close(ok)) },
  }
}
