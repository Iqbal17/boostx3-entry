/**
 * Boost X Daily (boost-x-daily-20261201-0600) — entry program.
 *
 * Contract (from the kit's RULES.txt, "The post file"): this program runs
 * twice in the grader's sandbox (Node 22), must exit 0 both times and write
 * the same bytes both times. Its one job is to copy POSTS.json — the list of
 * the entrant's X posts for this bounty — from the repository root into the
 * output directory the harness names (MAKEFUN_OUTPUT_DIR, /output by
 * default). Nothing the program writes is scored; the house reads POSTS.json
 * from the repository itself. The copy still has to be exact and reliable,
 * because a program that exits with an error fails the entry before scoring.
 *
 * Decision record — how to move POSTS.json from repo to output:
 *
 * 1. Plain copyFileSync and nothing else.
 *    + Shortest possible program; byte-exact by construction; deterministic.
 *    - Silent about everything: a missing file, a malformed POSTS.json, or a
 *      short write would surface only as a copy of whatever was there (or a
 *      crash with a bare stack). No chance to fail loudly with a clear cause.
 *
 * 2. Parse POSTS.json, validate it, re-serialize with JSON.stringify, write
 *    the re-serialized text.
 *    + The output is guaranteed well-formed JSON of the right shape.
 *    - Re-serialization rewrites the bytes (key order, spacing, trailing
 *      newline), so the output no longer matches the repository file the
 *      house actually reads. Two sources of truth for one list is a bug
 *      waiting for a quiet day; the contract says "copies POSTS.json", and a
 *      copy should be the same bytes.
 *
 * 3. Stream copy (createReadStream piped to createWriteStream).
 *    + Handles arbitrarily large files with constant memory.
 *    - POSTS.json holds at most 4 short URLs — a few hundred bytes. Streaming
 *      buys nothing here and pays for it with async completion ordering and
 *      error paths that are easy to get subtly wrong in a program that must
 *      never exit non-zero on a good input.
 *
 * Picked: candidate 1's byte-exact copyFileSync as the core, hardened in the
 * revision pass with the one part of candidate 2 that does not rewrite
 * anything — parse-and-validate the source before copying, purely as a
 * guard — plus a read-back comparison after the copy so the program proves
 * the bytes landed instead of assuming they did.
 */

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const botDir: string = process.env.MAKEFUN_BOT_DIR ?? ".";
const outputDir: string = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const source: string = join(botDir, "POSTS.json");
const destination: string = join(outputDir, "POSTS.json");

// Guard only — the copy below moves the raw bytes untouched. POSTS.json must
// be the list form the kit requires: an object whose "posts" is an array of
// 1 to 4 X status addresses. Anything else is a broken entry file, and
// failing here with a named cause beats copying it in silence.
const statusUrl: RegExp =
  /^https:\/\/(www\.|mobile\.)?(x\.com|twitter\.com)\/[^/]+\/status\/\d+$/;

function validatePosts(raw: string): void {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("POSTS.json: top level must be an object");
  }
  const posts: unknown = (parsed as { posts?: unknown }).posts;
  if (!Array.isArray(posts) || posts.length < 1 || posts.length > 4) {
    throw new Error("POSTS.json: \"posts\" must be an array of 1 to 4 addresses");
  }
  for (const item of posts) {
    if (typeof item !== "string" || !statusUrl.test(item)) {
      throw new Error(`POSTS.json: not an X status address: ${String(item)}`);
    }
  }
}

const sourceBytes: Buffer = readFileSync(source);
validatePosts(sourceBytes.toString("utf8"));

// Create the output directory if the harness has not, and never remove it:
// the rules forbid deleting /output itself, so this only ever adds.
mkdirSync(outputDir, { recursive: true });

copyFileSync(source, destination);

// Prove the copy instead of assuming it: the destination must hold exactly
// the source's bytes, or the run fails where the cause is visible.
const copiedBytes: Buffer = readFileSync(destination);
if (!copiedBytes.equals(sourceBytes)) {
  throw new Error("POSTS.json: copied bytes differ from the repository file");
}
