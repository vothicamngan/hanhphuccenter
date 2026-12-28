import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createConnection } from "mysql2/promise";

export async function updateSchema() {
  const connectionUrl = process.env.MYSQL_ADMIN_URL || process.env.MYSQL_URL;
  if (!connectionUrl) {
    process.stdout.write("Bỏ qua cập nhật bảng: chưa có MYSQL_URL.\n");
    return;
  }
  const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  const statements = schema.split(";").map((statement) => statement.trim()).filter(Boolean);
  const connection = await createConnection(connectionUrl);
  try {
    for (const statement of statements) await connection.query(statement);
    await connection.query("CREATE TABLE IF NOT EXISTS tuition_payments (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, tuition_record_id BIGINT UNSIGNED NOT NULL, amount BIGINT NOT NULL, payment_method VARCHAR(32) NOT NULL DEFAULT 'cash', paid_by VARCHAR(320) NOT NULL, paid_by_name VARCHAR(255) NOT NULL DEFAULT '', note VARCHAR(1000) NOT NULL DEFAULT '', paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY tuition_record_id (tuition_record_id), KEY paid_at (paid_at))");
    const migrations = [
      ["courses", "billing_unit", "VARCHAR(16) NOT NULL DEFAULT 'month'"],
      ["courses", "lesson_count", "INT NOT NULL DEFAULT 0"],
      ["center_classes", "care_employee_id", "BIGINT UNSIGNED NULL"],
      ["class_program_sessions", "class_review", "VARCHAR(2000) NOT NULL DEFAULT ''"],
      ["tuition_records", "class_id", "BIGINT UNSIGNED NULL"],
      ["tuition_records", "payment_period", "VARCHAR(16) NOT NULL DEFAULT 'month'"],
      ["tuition_records", "collection_type", "VARCHAR(16) NOT NULL DEFAULT 'course'"],
      ["tuition_records", "collection_value", "BIGINT NOT NULL DEFAULT 0"],
      ["tuition_records", "paid_by", "VARCHAR(320) NULL"],
      ["tuition_records", "paid_by_name", "VARCHAR(255) NULL"],
      ["student_admissions", "referrer_employee_id", "BIGINT UNSIGNED NULL"],
      ["student_admissions", "commission_percent", "DECIMAL(5,2) NOT NULL DEFAULT 0"],
      ["center_books", "publisher", "VARCHAR(255) NOT NULL DEFAULT ''"],
      ["book_receipts", "unit_cost", "BIGINT NOT NULL DEFAULT 0"],
      ["book_sales", "payment_method", "VARCHAR(32) NOT NULL DEFAULT 'cash'"],
      ["book_sales", "sale_code", "VARCHAR(64) NOT NULL DEFAULT ''"],
      ["book_receipts", "receipt_code", "VARCHAR(64) NOT NULL DEFAULT ''"],
      ["office_supply_receipts", "receipt_code", "VARCHAR(64) NOT NULL DEFAULT ''"],
      ["center_role_permissions", "name", "VARCHAR(80) NOT NULL DEFAULT ''"],
      ["student_enrollments", "start_session_number", "INT NOT NULL DEFAULT 1"],
      ["courses", "entrance_exam_id", "BIGINT UNSIGNED NULL"],
    ];
    const [examTable] = await connection.query(
      "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='entrance_exams' LIMIT 1",
    );
    if (examTable.length > 0) {
      const [hasSeconds] = await connection.query(
        "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='entrance_exams' AND COLUMN_NAME='speaking_seconds' LIMIT 1",
      );
      const [hasMinutes] = await connection.query(
        "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='entrance_exams' AND COLUMN_NAME='speaking_minutes' LIMIT 1",
      );
      if (hasSeconds.length > 0 && hasMinutes.length === 0) {
        await connection.query("ALTER TABLE entrance_exams ADD COLUMN speaking_minutes INT NOT NULL DEFAULT 2");
        await connection.query("UPDATE entrance_exams SET speaking_minutes = GREATEST(1, CEIL(speaking_seconds / 60))");
        await connection.query("ALTER TABLE entrance_exams DROP COLUMN speaking_seconds");
      }
    }
    for (const [table, column, definition] of migrations) {
      const [found] = await connection.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1", [table, column]);
      if (found.length === 0) await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
    process.stdout.write(`Đã cập nhật ${statements.length} bảng.\n`);
  } finally {
    await connection.end();
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  updateSchema().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
