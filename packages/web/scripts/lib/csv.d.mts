/** Types for the streaming CSV reader used by the seed generator. */
export declare function splitCsvLine(line: string): string[];
export declare function readCsv(
  path: string,
): AsyncGenerator<{ row: Record<string, string>; line: string }, void, unknown>;
