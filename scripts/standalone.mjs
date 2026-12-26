import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Package the existing build. The browser and the offline copy use the
// exact same JavaScript. Fail loudly if the bundler splits the entry point.
const read = (file) => readFileSync(join('web-dist', file), 'utf8')
const dataUri = (file, mime) =>
  'data:' + mime + ';base64,' + readFileSync(join('web-dist', file)).toString('base64')
const page = read('index.html')
const script = /<script type="module"[^>]*src="(\.\/assets\/[\w.-]+\.js)"><\/script>/
const style = /<link rel="stylesheet"[^>]*href="(\.\/assets\/[\w.-]+\.css)"\s*\/?>/
const js = read(page.match(script)[1]).replace(/<\/script/gi, '<\\/script')
const css = read(page.match(style)[1]).replace(
  /url\(["']?\.\/([\w.-]+\.woff2)["']?\)/g,
  (_, file) => 'url(' + dataUri('assets/' + file, 'font/woff2') + ')',
)

// Vite lists the JavaScript dependencies. Include the font and CSS
// notices as well, even if someone copies only the standalone HTML.
let notices = read('third-party.md')
for (const name of [
  'tailwindcss',
  '@fontsource-variable/inter',
  '@fontsource-variable/geist',
  '@fontsource/ibm-plex-mono',
]) {
  notices += '\n\n## ' + name + '\n\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8')
}
notices +=
  '\n\n## Lobe Icons 1.107.0 (Codex, Claude Code and MCP)\n\n' +
  readFileSync('src/web/marks/LICENSE', 'utf8') +
  '\nGitHub icon from Simple Icons (CC0). All marks belong to their respective owners.\n'
writeFileSync('web-dist/third-party.md', notices)
const attribution = ['NOTICE', 'LICENSE']
  .map((file) => {
    const text = readFileSync(file, 'utf8')
    writeFileSync(join('web-dist', file + '.txt'), text)
    return text
  })
  .join('\n')
notices = attribution + '\n' + notices
const bundled = page
  .replace('./mark.svg', dataUri('mark.svg', 'image/svg+xml'))
  .replace(script, () => '<script type="module">' + js + '</script>')
  .replace(style, () => '<style>' + css + '</style>')
  .replace('</body>', () => '<!--\n' + notices.replaceAll('-->', '--&gt;') + '\n-->\n</body>')
if (/\b(src|href)="\.\/assets\/|url\(["']?\.\/|<link rel="modulepreload"/.test(bundled)) {
  throw new Error('The offline playground still depends on another asset')
}
writeFileSync('web-dist/200ish.html', bundled)
console.log('Self-contained playground written to web-dist/200ish.html')
