import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

/** Split one CSV line honouring double-quoted fields with "" escapes. */
export function splitCsvLine(line) {
  const out = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { out.push(field); field = ''; }
    else field += c;
  }
  out.push(field);
  return out;
}

/** Stream a GLEIF CSV, yielding {row, line} per record. Assumes no embedded newlines. */
export async function* readCsv(path) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let header;
  for await (const line of rl) {
    if (!line) continue;
    const cells = splitCsvLine(line);
    if (!header) { header = cells; continue; }
    const row = {};
    for (let i = 0; i < header.length; i++) row[header[i]] = cells[i] ?? '';
    yield { row, line };
  }
}
