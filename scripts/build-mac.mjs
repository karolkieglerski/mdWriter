// Buduje mdWriter.app i prosty, skompresowany obraz DMG bez zależności od skryptu Findera/Tauri.
import { spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(process.execPath, [fileURLToPath(new URL('./tauri.mjs', import.meta.url)), 'build', '--bundles', 'app']);

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const arch = process.arch === 'arm64' ? 'aarch64' : process.arch === 'x64' ? 'x64' : process.arch;
const baseName = `mdWriter_${pkg.version}_${arch}`;
const app = join(root, 'src-tauri/target/release/bundle/macos/mdWriter.app');
const dmg = join(root, `src-tauri/target/release/bundle/dmg/${baseName}.dmg`);
const installer = join(root, 'installer');
const installerDmg = join(installer, `${baseName}.dmg`);
const stage = await mkdtemp(join(tmpdir(), 'mdwriter-dmg-'));

try {
  await cp(app, join(stage, 'mdWriter.app'), { recursive: true });
  const { symlink } = await import('node:fs/promises');
  await symlink('/Applications', join(stage, 'Applications'));
  await rm(dmg, { force: true });
  run('hdiutil', [
    'create', '-volname', 'mdWriter', '-fs', 'HFS+', '-format', 'UDZO',
    '-srcfolder', stage, '-ov', dmg,
  ]);

  await mkdir(installer, { recursive: true });
  await copyFile(dmg, installerDmg);

  console.log(`\nmacOS build ready:
  App: ${app}
  DMG: ${dmg}
  Installer DMG: ${installerDmg}`);
} finally {
  await rm(stage, { recursive: true, force: true });
}
