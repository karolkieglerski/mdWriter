// Umożliwia uruchamianie skryptów npm także przed ponownym otwarciem Terminala po instalacji Rust.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const cargoBin = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'bin');
const env = {
  ...process.env,
  PATH: [cargoBin, process.env.PATH].filter(Boolean).join(delimiter),
};
const cli = join(project, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], {
  cwd: project,
  env,
  stdio: 'inherit',
});
child.on('error', (error) => {
  console.error(`Nie udało się uruchomić Tauri: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
