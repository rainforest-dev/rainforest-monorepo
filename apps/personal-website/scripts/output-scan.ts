import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export const PRIVATE_HOST_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: 'ollama port', re: /:11434\b/ },
  { name: 'ollama embed route', re: /\/api\/embed\b/ },
  { name: 'ollama chat route', re: /\/api\/chat\b/ },
  { name: 'tailnet host', re: /\.ts\.net\b/ },
  {
    name: 'mDNS host',
    re: /(?:\/\/|@|["'`])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.local\b(?![.\w-])/i,
  },
  { name: 'RFC 1918 10/8', re: /\b10(?:\.\d{1,3}){3}\b/ },
  {
    name: 'RFC 1918 172.16/12',
    re: /\b172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}\b/,
  },
  { name: 'RFC 1918 192.168/16', re: /\b192\.168(?:\.\d{1,3}){2}\b/ },
];

/**
 * Text that looks like a private route and is not one. The AI SDK's chat transport, bundled
 * with the lab's page agent, carries its own default `{ api = "/api/chat" }`: a same-origin
 * path this site never serves or calls (the agent posts to `/api/agent`). Only that exact
 * destructured default parameter is set aside; a config such as `{ api: "/api/chat" }`, an
 * assignment, or `base + "/api/chat"` is still flagged.
 *
 * three.js, bundled with the page agent's 3D scenes, carries a table of every byte as dotted
 * hex (`00.01.…0f.10.11.12.13.…ff`), and `10.11.12.13` inside it reads as a 10/8 address. A run
 * of nine or more dotted hex pairs is set aside: an address has four parts.
 */
const KNOWN_PUBLIC: readonly RegExp[] = [
  /\{\s*api\s*(?::\s*\w+\s*)?=\s*"\/api\/chat"/g,
  /(?:[0-9a-f]{2}\.){8,}[0-9a-f]{2}/gi,
];

const TEXT = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.html',
  '.json',
  '.css',
  '.txt',
  '.xml',
  '.webmanifest',
]);

export type OutputHit = { file: string; pattern: string; excerpt: string };

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile() && TEXT.has(extname(entry.name))) yield path;
  }
}

export function scanOutput(dir: string): OutputHit[] {
  const hits: OutputHit[] = [];
  for (const file of files(dir)) {
    const text = KNOWN_PUBLIC.reduce(
      (kept, known) => kept.replace(known, ''),
      readFileSync(file, 'utf8'),
    );
    for (const { name, re } of PRIVATE_HOST_PATTERNS) {
      const match = re.exec(text);
      if (!match) continue;
      const at = match.index;
      hits.push({
        file: relative(dir, file),
        pattern: name,
        excerpt: text.slice(Math.max(0, at - 40), at + match[0].length + 40),
      });
    }
  }
  return hits;
}
