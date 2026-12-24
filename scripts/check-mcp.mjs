import { fileURLToPath } from 'node:url'
import { checkMcp } from '../dist/mcp/check.js'

await checkMcp(fileURLToPath(new URL('../dist/cli.js', import.meta.url)))
console.log('Local MCP server ready. Editor registration is separate.')
