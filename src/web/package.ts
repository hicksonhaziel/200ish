import { peerDependencies, version } from '../../package.json'

// Keep the website, offline kit and packaged lab on the same release.
export const packageName = '200ish@' + version
export const sdkVersion = peerDependencies.solami
export const install = 'npm install -D ' + packageName
export const sdk = 'npx --yes -p ' + packageName + ' -p solami@' + sdkVersion + ' 200ish'
export { version }
