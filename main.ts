const fs = require('node:fs');

function hashLine(data, start, end) {
  let hash = 0x811c9dc5;
  for (let i = start; i < end; i++) {
    hash = Math.imul(hash ^ data[i], 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

const inputName = fs.readdirSync('/input').find((name) => name.endsWith('.in'));
if (inputName === undefined) throw new Error('No .in file found in /input');

const data = fs.readFileSync('/input/' + inputName);
const size = data.length;
let lineCount = 0;
for (let i = 0; i < size; i++) {
  if (data[i] === 10) lineCount++;
}
if (size > 0 && data[size - 1] !== 10) lineCount++;

let capacity = 1;
while (capacity < lineCount * 1.5) capacity *= 2;
const mask = capacity - 1;
const hashes = new Uint32Array(capacity);
const starts = new Uint32Array(capacity);
const lastLines = new Uint32Array(capacity);
const keep = new Uint8Array(lineCount);

let lineStart = 0;
let lineIndex = 0;
while (lineStart < size) {
  let lineEnd = lineStart;
  while (lineEnd < size && data[lineEnd] !== 10) lineEnd++;

  const hash = hashLine(data, lineStart, lineEnd);
  const lineLength = lineEnd - lineStart;
  let slot = hash & mask;

  while (starts[slot] !== 0) {
    if (hashes[slot] === hash) {
      const previousStart = starts[slot] - 1;
      const previousEnd = previousStart + lineLength;
      let equal = previousEnd < size && data[previousEnd] === 10;
      for (let i = 0; equal && i < lineLength; i++) {
        if (data[previousStart + i] !== data[lineStart + i]) equal = false;
      }
      if (equal) break;
    }
    slot = (slot + 1) & mask;
  }

  hashes[slot] = hash;
  starts[slot] = lineStart + 1;
  lastLines[slot] = lineIndex;

  lineIndex++;
  lineStart = lineEnd + 1;
}

for (let slot = 0; slot < capacity; slot++) {
  if (starts[slot] !== 0) keep[lastLines[slot]] = 1;
}

const output = Buffer.allocUnsafe(size + (size > 0 && data[size - 1] !== 10 ? 1 : 0));
let outputLength = 0;
lineStart = 0;
lineIndex = 0;
while (lineStart < size) {
  let lineEnd = lineStart;
  while (lineEnd < size && data[lineEnd] !== 10) lineEnd++;

  if (keep[lineIndex]) {
    outputLength += data.copy(output, outputLength, lineStart, lineEnd);
    output[outputLength++] = 10;
  }

  lineIndex++;
  lineStart = lineEnd + 1;
}

fs.mkdirSync('/output', { recursive: true });
fs.writeFileSync('/output/' + inputName.replace(/\.in$/, '.out'), output.subarray(0, outputLength));
