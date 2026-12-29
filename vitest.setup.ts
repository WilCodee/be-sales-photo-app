import * as fs from 'fs';
import * as path from 'path';

// Load test.env into process.env so modules that parse env at import time
// (src/env.ts, src/index.ts) work in tests without real secrets or network.
const envPath = path.resolve(process.cwd(), 'test.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
