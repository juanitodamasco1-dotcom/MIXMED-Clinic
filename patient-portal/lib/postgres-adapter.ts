import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";

export type RowDataPacket = Record<string, string | number | boolean | null>;
export interface ResultSetHeader { affectedRows: number; insertId: number; }

// Retain a masked lexical structure alongside bound SQL so keywords in quoted
// clinical literals or comments cannot affect automatic RETURNING detection.
function lexicalSql(sql: string, count: number): { text: string; structure: string } {
  let text = "", structure = "", index = 0, parameter = 0;
  function append(value: string, kind: "code" | "literal" | "comment" = "code") {
    text += value;
    structure += kind === "code" ? value : kind === "literal"
      ? " ".repeat(Math.max(value.length - 1, 0)) + "x"
      : value.replace(/[^\r\n]/g, " ");
  }
  while (index < sql.length) {
    const char = sql[index];
    if (char === "'" || char === '"') {
      const quote = char, start = index++;
      const escaped = quote === "'" && /[eE]/.test(sql[start - 1] || " ") && !/[\w$]/.test(sql[start - 2] || " ");
      let closed = false;
      while (index < sql.length) {
        const current = sql[index++];
        if (escaped && current === "\\" && index < sql.length) { index++; continue; }
        if (current === quote) {
          if (sql[index] === quote) index++;
          else { closed = true; break; }
        }
      }
      if (!closed) throw new Error("Unterminated SQL quoted value.");
      append(sql.slice(start, index), "literal");
    } else if (sql.startsWith("--", index)) {
      const end = sql.indexOf("\n", index);
      const next = end < 0 ? sql.length : end + 1;
      append(sql.slice(index, next), "comment"); index = next;
    } else if (sql.startsWith("/*", index)) {
      const start = index; let depth = 1; index += 2;
      while (index < sql.length && depth) {
        if (sql.startsWith("/*", index)) { depth++; index += 2; }
        else if (sql.startsWith("*/", index)) { depth--; index += 2; }
        else index++;
      }
      if (depth) throw new Error("Unterminated SQL block comment.");
      append(sql.slice(start, index), "comment");
    } else if (char === "$" && /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.test(sql.slice(index))) {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(index))![0];
      const end = sql.indexOf(tag, index + tag.length);
      if (end < 0) throw new Error("Unterminated SQL dollar string.");
      append(sql.slice(index, end + tag.length), "literal"); index = end + tag.length;
    } else if (char === "?") { append(`$${++parameter}`); index++; }
    else { append(char); index++; }
  }
  if (parameter !== count) throw new Error("SQL parameter count mismatch.");
  return { text, structure };
}

// Parameter binding never interpolates or examines values supplied by callers.
export function parameterize(sql: string, count: number): string {
  return lexicalSql(sql, count).text;
}

type Executor = Pick<Pool | PoolClient, "query">;
function statement(sql: string, values: unknown[], returningId: boolean): string {
  const { text, structure } = lexicalSql(sql, values.length);
  if (returningId && /^\s*INSERT\s+INTO\s+(?:clinic\.)?(?:users|appointments|medical_records|announcements)\b/i.test(structure) && !/\bRETURNING\b/i.test(structure)) {
    const end = structure.trimEnd().length;
    const insertAt = structure[end - 1] === ";" ? end - 1 : end;
    // Insert before trailing comments so a final -- comment cannot swallow it.
    return `${text.slice(0, insertAt)} RETURNING id${text.slice(insertAt)}`;
  }
  return text;
}
export class DatabaseExecutor {
  constructor(protected executor: Executor) {}
  async query<T = RowDataPacket[]>(sql: string, values: unknown[] = []): Promise<[T]> {
    const result: QueryResult<QueryResultRow> = await this.executor.query(statement(sql, values, false), values);
    return [result.rows as T];
  }
  async execute<T = ResultSetHeader>(sql: string, values: unknown[] = []): Promise<[T]> {
    const result: QueryResult<QueryResultRow> = await this.executor.query(statement(sql, values, true), values);
    const record = { affectedRows: result.rowCount || 0, insertId: result.rows[0]?.id == null ? 0 : Number(result.rows[0].id) };
    return [record as T];
  }
}
export class PoolConnection extends DatabaseExecutor {
  constructor(private client: PoolClient) { super(client); }
  async beginTransaction() {
    await this.client.query("BEGIN");
    // Supavisor transaction pooling may replace the backend between transactions.
    // Apply transaction-local limits on the same backend that executes the writes.
    await this.client.query("SET LOCAL statement_timeout = '15s'");
    await this.client.query("SET LOCAL lock_timeout = '5s'");
  }
  async commit() { await this.client.query("COMMIT"); }
  async rollback() { await this.client.query("ROLLBACK"); }
  release() { this.client.release(); }
}
export class DatabasePool extends DatabaseExecutor {
  constructor(private pool: Pool) { super(pool); }
  async getConnection(): Promise<PoolConnection> { return new PoolConnection(await this.pool.connect()); }
}
