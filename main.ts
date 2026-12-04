// main.ts — Starfall Salvage entrypoint (Node 22, standard library only).
//
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and
// no network request). This program hands it in: it copies game/ and
// screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library.
//
// Strictly synchronous: copies + one dossier write, no waiting, no network,
// no subprocess, no server, no browser. It finishes in well under a second.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files, in all,
// or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The grader runs with /bot read-only, so a copied file keeps its read-only
// mode: make every copy writable (files 0644, directories 0755) so the
// dossier step and the grader's reader never trip over a mode, and so the
// output tree is readable by any user, as the grader requires.
makeWritable(join(out, 'game'));
makeWritable(join(out, 'screenshots'));

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots'), { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.')).length;
  console.log(`Starfall Salvage handed in: game/ + ${shots} screenshots + dossier.json (${dossier.length.toLocaleString('en-US')} bytes) -> ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, err));
  process.exitCode = 1;
}

/** Walk a copied tree and set files 0644, directories 0755. Synchronous. */
function makeWritable(root: string): void {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }
  try {
    chmodSync(root, 0o755);
  } catch {
    // A directory we cannot chmod is still readable; the dossier step says so.
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    try {
      if (entry.isDirectory()) makeWritable(path);
      else if (entry.isFile()) chmodSync(path, 0o644);
    } catch {
      // Leave the file as copied; buildDossier reports what it cannot read.
    }
  }
}

/**
 * What main.ts prints on stderr when buildDossier refuses: every cap the
 * output tree breaks, then buildDossier's own words. Reads only directory
 * listings, file sizes and each screenshot's first 8 bytes.
 */
function refusalReport(dir: string, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  let gameFiles = 0;
  let gameBytes = 0;
  let indexBytes = -1;
  const walk = (path: string): void => {
    let entries;
    try {
      entries = readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${path} cannot be read`);
      return;
    }
    for (const e of entries) {
      const p = join(path, e.name);
      gameFiles++;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        const size = lstatSync(p).size;
        gameBytes += size;
        if (p === join(gameDir, 'index.html')) indexBytes = size;
        if (Buffer.byteLength(p.slice(gameDir.length + 1)) > GAME_PATH_MAX_BYTES) {
          found.push(`dossier cap: a path under game/ is over ${n(GAME_PATH_MAX_BYTES)} bytes`);
        }
      } else {
        found.push(`dossier: ${p} is a symbolic link or special file`);
      }
    }
  };
  if (!existsSync(gameDir)) found.push('dossier: game/ is missing or not a directory');
  else {
    walk(gameDir);
    if (gameFiles > caps.game_max_files) found.push(`dossier cap: game/ has ${n(gameFiles)} files and directories (max ${n(caps.game_max_files)})`);
    if (gameBytes > caps.game_max_bytes) found.push(`dossier cap: game/'s files come to ${n(gameBytes)} bytes (max ${n(caps.game_max_bytes)})`);
    if (indexBytes === -1) found.push('dossier: game/index.html is missing');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${n(indexBytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory');
  else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)})`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
