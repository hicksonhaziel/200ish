import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Alight requires HTTPS. The isolated child trusts this temporary CA via
// SSL_CERT_FILE. Nothing is installed in the machine's certificate store.
export async function localTls(cwd) {
  function openssl(args) {
    execFileSync('openssl', args.split(' '), { cwd, stdio: 'pipe' })
  }
  openssl(
    'req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 1 -subj /CN=200ish-test -addext basicConstraints=critical,CA:TRUE -keyout ca.key -out ca.pem',
  )
  openssl(
    'req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj /CN=127.0.0.1 -keyout server.key -out server.csr',
  )
  await writeFile(
    join(cwd, 'server.ext'),
    'subjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\n',
  )
  openssl(
    'x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 -extfile server.ext -out server.pem',
  )
  return {
    key: await readFile(join(cwd, 'server.key')),
    cert: await readFile(join(cwd, 'server.pem')),
  }
}
