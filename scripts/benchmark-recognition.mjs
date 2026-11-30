#!/usr/bin/env node
/**
 * Offline recognition benchmark for real speakerphone calls.
 *
 * Feed it 10–20 clips recorded on the target phone (speakerphone on, 16 kHz or the
 * phone's native capture rate). For each clip keep the recognizer output next to the
 * ground truth:
 *
 *   clips/
 *     001.wav
 *     001.ref.txt   # what the caller actually said
 *     001.hyp.txt   # what Pause/Vosk/Sarvam produced
 *     002.wav
 *     ...
 *
 * Or pass a JSON manifest:
 *
 *   [{ "id": "001", "reference": "...", "hypothesis": "..." }]
 *
 * Usage:
 *   npm run benchmark:recognition -- --dir ./clips
 *   npm run benchmark:recognition -- --manifest ./clips/results.json
 *
 * It prints WER per clip, the rules each hypothesis fires, and a summary. It never
 * uploads audio and never writes transcripts; this is a local developer tool.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function loadEngine() {
  const dist = path.join(root, '.test-dist', 'engine');
  if (!fs.existsSync(path.join(dist, 'language.js'))) {
    console.error('Missing .test-dist. Run `npm test` (or `tsc -p tsconfig.test.json`) first.');
    process.exit(1);
  }
  return {
    language: require(path.join(dist, 'language.js')),
    risk: require(path.join(dist, 'riskEngine.js')),
  };
}

function parseArgs(argv) {
  const args = { dir: '', manifest: '', json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir') args.dir = argv[++i] ?? '';
    else if (arg === '--manifest') args.manifest = argv[++i] ?? '';
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
  }
  return args;
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

function loadFromDir(dir) {
  const rows = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile());
  const hypotheses = new Map(
    entries
      .filter((e) => e.name.endsWith('.hyp.txt'))
      .map((e) => [e.name.slice(0, -'.hyp.txt'.length), path.join(dir, e.name)])
  );
  for (const entry of entries) {
    if (!entry.name.endsWith('.ref.txt')) continue;
    const id = entry.name.slice(0, -'.ref.txt'.length);
    const reference = readText(path.join(dir, entry.name));
    const hypPath = hypotheses.get(id);
    const hypothesis = hypPath ? readText(hypPath) : '';
    rows.push({ id, reference, hypothesis });
  }
  return rows;
}

function loadFromManifest(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Manifest must be a JSON array');
  return parsed.map((row, index) => ({
    id: String(row.id ?? index + 1),
    reference: String(row.reference ?? ''),
    hypothesis: String(row.hypothesis ?? ''),
  }));
}

function editDistance(a, b) {
  if (a === b) return 0;
  const rows = b.length + 1;
  const cols = a.length + 1;
  let prev = new Array(cols);
  let curr = new Array(cols);
  for (let j = 0; j < cols; j += 1) prev[j] = j;
  for (let i = 1; i < rows; i += 1) {
    curr[0] = i;
    for (let j = 1; j < cols; j += 1) {
      const cost = b[i - 1] === a[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[cols - 1];
}

export function wordErrorRate(reference, hypothesis, normalize) {
  const ref = normalize(reference).split(' ').filter(Boolean);
  const hyp = normalize(hypothesis).split(' ').filter(Boolean);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
  return editDistance(ref, hyp) / ref.length;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/benchmark-recognition.mjs --dir <clips> | --manifest <file.json> [--json]');
    return;
  }
  const { language, risk } = loadEngine();

  let rows = [];
  if (args.manifest) rows = loadFromManifest(args.manifest);
  else if (args.dir) rows = loadFromDir(args.dir);
  if (rows.length === 0) {
    console.error('No clips found. Pass --dir with .ref.txt/.hyp.txt pairs or --manifest results.json');
    process.exit(1);
  }

  const results = rows.map((row) => {
    const wer = wordErrorRate(row.reference, row.hypothesis, language.normalizeForMatching);
    const matches = risk.matchRulesInText(row.hypothesis || '');
    const refMatches = risk.matchRulesInText(row.reference || '');
    const detected = language.detectLanguageEvidence([row.hypothesis]);
    return {
      id: row.id,
      wer: Number(wer.toFixed(3)),
      detectedLanguage: detected,
      rules: matches.map((m) => m.id),
      missedRules: refMatches.map((m) => m.id).filter((id) => !matches.some((m) => m.id === id)),
      hypothesis: row.hypothesis,
    };
  });

  const meanWer = results.reduce((sum, r) => sum + r.wer, 0) / results.length;
  const ruleCounts = new Map();
  const missedCounts = new Map();
  for (const result of results) {
    for (const id of result.rules) ruleCounts.set(id, (ruleCounts.get(id) ?? 0) + 1);
    for (const id of result.missedRules) missedCounts.set(id, (missedCounts.get(id) ?? 0) + 1);
  }

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          clips: results.length,
          meanWer: Number(meanWer.toFixed(3)),
          results,
          ruleCounts: Object.fromEntries([...ruleCounts.entries()].sort()),
          missedRuleCounts: Object.fromEntries([...missedCounts.entries()].sort()),
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`\nPause recognition benchmark — ${results.length} clip(s)\n`);
  for (const result of results) {
    console.log(
      `${result.id.padEnd(6)} WER ${(result.wer * 100).toFixed(1).padStart(5)}%  ` +
        `lang=${result.detectedLanguage.padEnd(5)} rules=[${result.rules.join(', ')}]` +
        (result.missedRules.length ? `  MISSED=[${result.missedRules.join(', ')}]` : '')
    );
    if (result.hypothesis) console.log(`       hyp: ${result.hypothesis}`);
  }
  console.log(`\nMean WER: ${(meanWer * 100).toFixed(1)}%`);
  console.log(
    `Rules fired: ${
      [...ruleCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => `${id}×${count}`)
        .join(', ') || '(none)'
    }`
  );
  if (missedCounts.size) {
    console.log(
      `Rules present in reference but missed: ${[...missedCounts.entries()]
        .map(([id, count]) => `${id}×${count}`)
        .join(', ')}`
    );
  }
  if (results.length < 10) {
    console.log('\nNote: aim for 10–20 speakerphone clips before trusting these numbers.');
  }
  console.log('');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
