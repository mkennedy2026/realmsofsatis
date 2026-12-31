// Builds the Windows app: the game, the app around it and cloudflared, into release/*.exe.
// `node build.mjs` stages build/; `node build.mjs --exe` also packs the portable .exe.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = fileURLToPath(new URL('.', import.meta.url));
process.chdir(here);
const run = (command, cwd = here) => execSync(command, { cwd, stdio: 'inherit' });

// Cloudflare's own binary, from their GitHub releases, pinned by the checksum they publish.
const pin = JSON.parse(readFileSync('cloudflared.json', 'utf8'));
const file = 'vendor/cloudflared.exe';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
if (!existsSync(file) || sha(readFileSync(file)) !== pin.sha256) {
  const said = await fetch(`https://github.com/cloudflare/cloudflared/releases/download/${pin.version}/cloudflared-windows-amd64.exe`);
  if (!said.ok) throw new Error(`cloudflared could not be downloaded: ${said.status}`);
  const bytes = Buffer.from(await said.arrayBuffer());
  if (sha(bytes) !== pin.sha256) throw new Error('cloudflared does not match its checksum');
  mkdirSync('vendor', { recursive: true });
  writeFileSync(file, bytes);
}

run('npm run build', '..');
rmSync('build', { recursive: true, force: true });
cpSync('../dist', 'build/game', { recursive: true });
cpSync('ui', 'build/ui', { recursive: true });
const { version } = JSON.parse(readFileSync('../package.json', 'utf8'));
writeFileSync('build/package.json', JSON.stringify({ name: 'realms-of-satis', productName: 'Realms of Satis', version, description: 'Realms of Satis', author: 'Realms of Satis', main: 'main.cjs' }, null, 2));
const common = { bundle: true, platform: 'node', target: 'node22', external: ['electron', 'bufferutil', 'utf-8-validate'], logLevel: 'warning', absWorkingDir: here };
await build({ ...common, entryPoints: ['main.ts'], outfile: 'build/main.cjs', format: 'cjs' });
await build({ ...common, entryPoints: ['preload.ts'], outfile: 'build/preload.cjs', format: 'cjs' });
// It reads ../package.json from where it sits, for the version, so it sits one folder down.
await build({
  ...common, entryPoints: ['host-entry.ts'], outfile: 'build/host/host.mjs', format: 'esm', define: { __VERSION__: JSON.stringify(version) },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});

if (process.argv.includes('--exe')) run('npx electron-builder --win portable --publish never');
