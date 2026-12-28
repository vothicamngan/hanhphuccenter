/**
 * Sửa file nghe đầu vào bị lưu nhầm đuôi .webm (nội dung MP3) + cập nhật audio_path trong DB.
 * Chạy: node scripts/fix-entrance-audio-extensions.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const audioDir = path.join(root, "public", "uploads", "entrance-tests", "audio");

function sniffExt(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return "mp3";
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return "mp3";
  if (buffer.length >= 4 && buffer.toString("ascii", 0, 4) === "RIFF") return "wav";
  if (buffer.length >= 4 && buffer.toString("ascii", 0, 4) === "OggS") return "ogg";
  if (buffer.length >= 4 && buffer.toString("ascii", 0, 4) === "\x1aE\xdf\xa3") return "webm";
  return null;
}

async function main() {
  const connectionUrl = process.env.MYSQL_ADMIN_URL || process.env.MYSQL_URL;
  if (!connectionUrl) throw new Error("Thiếu MYSQL_URL trong .env.local");
  if (!fs.existsSync(audioDir)) {
    console.log("Không có thư mục audio.");
    return;
  }
  const renames = [];
  for (const name of fs.readdirSync(audioDir)) {
    if (!name.endsWith(".webm")) continue;
    const full = path.join(audioDir, name);
    const head = fs.readFileSync(full).subarray(0, 16);
    const real = sniffExt(head);
    if (!real || real === "webm") continue;
    const nextName = name.replace(/\.webm$/iu, `.${real}`);
    const nextFull = path.join(audioDir, nextName);
    if (fs.existsSync(nextFull)) fs.unlinkSync(nextFull);
    fs.renameSync(full, nextFull);
    const oldUrl = `/uploads/entrance-tests/audio/${name}`;
    const newUrl = `/uploads/entrance-tests/audio/${nextName}`;
    renames.push({ oldUrl, newUrl });
    console.log(`Đổi tên: ${name} → ${nextName}`);
  }
  if (!renames.length) console.log("Không có file .webm cần đổi tên trên đĩa.");
  const conn = await mysql.createConnection(connectionUrl);
  try {
    for (const { oldUrl, newUrl } of renames) {
      const [result] = await conn.execute("UPDATE entrance_exam_parts SET audio_path=? WHERE audio_path=?", [newUrl, oldUrl]);
      if (result.affectedRows) console.log(`DB: ${oldUrl} → ${newUrl} (${result.affectedRows} phần)`);
    }
    const [rows] = await conn.query("SELECT id, audio_path AS audioPath FROM entrance_exam_parts WHERE audio_path LIKE '%.webm'");
    for (const row of rows) {
      const oldUrl = String(row.audioPath);
      const base = path.basename(oldUrl, ".webm");
      const mp3Path = path.join(audioDir, `${base}.mp3`);
      const webmPath = path.join(audioDir, `${base}.webm`);
      if (!fs.existsSync(mp3Path) || fs.existsSync(webmPath)) continue;
      const newUrl = oldUrl.replace(/\.webm$/iu, ".mp3");
      const [result] = await conn.execute("UPDATE entrance_exam_parts SET audio_path=? WHERE id=?", [newUrl, row.id]);
      if (result.affectedRows) console.log(`DB đồng bộ part #${row.id}: ${newUrl}`);
    }
  } finally {
    await conn.end();
  }
  console.log("Xong.");
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});