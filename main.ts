import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function hashLine(data: Buffer, start: number, end: number): number {
  let hash = 0x811c9dc5;
  for (let i = start; i < end; i++) {
    hash = Math.imul(hash ^ data[i], 0x01000193);
  }
  return hash >>> 0;
}

function hashLineSecondary(
  data: Buffer,
  start: number,
  end: number,
): number {
  let hash = 0xdeadbeef;
  for (let i = start; i < end; i++) {
    hash = Math.imul(hash ^ data[i], 0x01000193);
  }
  return hash >>> 0;
}

function sameLine(
  data: Buffer,
  firstStart: number,
  secondStart: number,
  length: number,
): boolean {
  for (let i = 0; i < length; i++) {
    if (data[firstStart + i] !== data[secondStart + i]) return false;
  }
  return true;
}

function dedupe(data: Buffer): Buffer {
  if (data.length === 0) return Buffer.alloc(0);

  let capacity = 1024;
  const wideOffsets = data.length > 0xffffffff;
  let records: Uint32Array | Float64Array = wideOffsets
    ? new Float64Array(capacity * 3)
    : new Uint32Array(capacity * 3);
  let count = 0;
  let outputLength = 0;
  const buckets = new Map<number, number | Map<number, number>>();

  // Each record stores the line start, line byte length, and the next
  // record in its bucket chain (as an index plus one; zero means end).
  let lineEnd = data.length;
  if (data[data.length - 1] === 10) lineEnd--;

  while (lineEnd >= 0) {
    const previousLF =
      lineEnd > 0 ? data.lastIndexOf(10, lineEnd - 1) : -1;
    const start = previousLF + 1;
    const length = lineEnd - start;
    const hash = hashLine(data, start, lineEnd);
    const bucket = buckets.get(hash);

    let candidate: number | undefined;
    let secondaryHash: number | undefined;

    if (typeof bucket === "number") {
      candidate = bucket;
    } else if (bucket !== undefined) {
      secondaryHash = hashLineSecondary(data, start, lineEnd);
      candidate = bucket.get(secondaryHash);
    }

    let found = false;
    let chainLength = 0;

    while (candidate !== undefined) {
      const record = candidate - 1;
      const offset = record * 3;
      if (
        records[offset + 1] === length &&
        sameLine(data, records[offset], start, length)
      ) {
        found = true;
        break;
      }
      candidate = records[offset + 2] || undefined;
      if (typeof bucket === "number") chainLength++;
    }

    if (!found) {
      if (count === capacity) {
        const grown = wideOffsets
          ? new Float64Array(capacity * 2 * 3)
          : new Uint32Array(capacity * 2 * 3);
        grown.set(records);
        records = grown;
        capacity *= 2;
      }

      const offset = count * 3;
      records[offset] = start;
      records[offset + 1] = length;

      if (bucket === undefined) {
        records[offset + 2] = 0;
        buckets.set(hash, count + 1);
      } else if (typeof bucket === "number") {
        // Promote long primary chains to secondary-hash buckets.
        if (chainLength >= 8) {
          const secondaryBuckets = new Map<number, number>();
          let prior = bucket;

          while (prior !== 0) {
            const priorRecord = prior - 1;
            const priorOffset = priorRecord * 3;
            const next = records[priorOffset + 2];
            const fingerprint = hashLineSecondary(
              data,
              records[priorOffset],
              records[priorOffset] + records[priorOffset + 1],
            );
            records[priorOffset + 2] =
              secondaryBuckets.get(fingerprint) || 0;
            secondaryBuckets.set(fingerprint, prior);
            prior = next;
          }

          const fingerprint = hashLineSecondary(data, start, lineEnd);
          records[offset + 2] =
            secondaryBuckets.get(fingerprint) || 0;
          secondaryBuckets.set(fingerprint, count + 1);
          buckets.set(hash, secondaryBuckets);
        } else {
          records[offset + 2] = bucket;
          buckets.set(hash, count + 1);
        }
      } else {
        const fingerprint =
          secondaryHash ?? hashLineSecondary(data, start, lineEnd);
        records[offset + 2] = bucket.get(fingerprint) || 0;
        bucket.set(fingerprint, count + 1);
      }

      count++;
      outputLength += length + 1;
    }

    lineEnd = previousLF;
  }

  const output = Buffer.allocUnsafe(outputLength);
  let outputOffset = 0;

  // The reverse scan found lines in descending last-occurrence order.
  // Writing records backward restores the required ascending order.
  for (let record = count - 1; record >= 0; record--) {
    const offset = record * 3;
    const start = records[offset];
    const length = records[offset + 1];
    data.copy(output, outputOffset, start, start + length);
    outputOffset += length;
    output[outputOffset++] = 10;
  }

  return output;
}

const inputDirectory = "/input";
const outputDirectory = "/output";
mkdirSync(outputDirectory, { recursive: true });

for (const name of readdirSync(inputDirectory)) {
  if (!name.endsWith(".in")) continue;

  const inputPath = join(inputDirectory, name);
  const outputPath = join(outputDirectory, `${name.slice(0, -3)}.out`);
  const input = readFileSync(inputPath);
  writeFileSync(outputPath, dedupe(input));
}
