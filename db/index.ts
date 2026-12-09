import { createPool, type Pool, type ResultSetHeader } from "mysql2/promise";

let pool: Pool | undefined;

function getPool(): Pool {
  if (pool) return pool;
  const url = process.env.MYSQL_URL || process.env.MYSQL_ADMIN_URL;
  if (!url) throw new Error("MYSQL_URL is not configured.");
  pool = createPool({ uri: url, dateStrings: true });
  return pool;
}

export async function rows<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T[]> {
  const [result] = await getPool().query(sql, values as never[]);
  return result as T[];
}

export async function row<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T | null> {
  return (await rows<T>(sql, values))[0] ?? null;
}

export async function execute(sql: string, values: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await getPool().execute<ResultSetHeader>(sql, values as never[]);
  return result;
}

export async function transaction<T>(work: (connection: Awaited<ReturnType<Pool["getConnection"]>>) => Promise<T>): Promise<T> {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  await pool.end();
  pool = undefined;
}
