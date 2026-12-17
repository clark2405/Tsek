// Builds the Rust checking core (../core) to WebAssembly, twice:
//   src/wasm/tsek_core.wasm           what the app loads: the sheet reader only
//   src/wasm/tsek_core_analysis.wasm  also scoring and item analysis, for the
//                                     tests that compare it with the TypeScript core
//
// Needs Rust with the wasm32 target:  rustup target add wasm32-unknown-unknown
// Without it the app still works: it falls back to the TypeScript reader.
// Pass --if-available to skip quietly when cargo isn't installed.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const crate = join(here, '..', '..', 'core');
const outDir = join(here, '..', 'src', 'wasm');
const target = 'wasm32-unknown-unknown';
const optional = process.argv.includes('--if-available');

const probe = spawnSync('cargo', ['--version'], { stdio: 'ignore' });
if (probe.error || probe.status !== 0) {
  const msg = 'cargo not found: skipping the Rust core (the app will use the TypeScript reader).';
  if (optional) {
    console.warn(msg);
    process.exit(0);
  }
  console.error(`${msg}\nInstall Rust from https://rustup.rs, then: rustup target add ${target}`);
  process.exit(1);
}

function build(features, file) {
  const args = ['build', '--release', '--target', target, '--manifest-path', join(crate, 'Cargo.toml')];
  if (features) args.push('--features', features);
  const run = spawnSync('cargo', args, { stdio: 'inherit' });
  if (run.status !== 0) {
    console.error(`The Rust core didn’t build. If the target is missing: rustup target add ${target}`);
    process.exit(run.status || 1);
  }
  const built = join(crate, 'target', target, 'release', 'tsek_core.wasm');
  copyFileSync(built, join(outDir, file));
  console.log(`Rust core: src/wasm/${file} (${Math.round(statSync(built).size / 1024)} KB)`);
}

mkdirSync(outDir, { recursive: true });
build('', 'tsek_core.wasm');
build('analysis', 'tsek_core_analysis.wasm');
