/**
 * Reset an admin/staff password (and clear any login lock).
 *
 * Run from the project root, on the machine/server that holds data/socialspin.db:
 *   ADMIN_EMAIL="you@example.com" NEW_PASSWORD="your-new-strong-password" npm run admin:reset
 *
 * - ADMIN_EMAIL is optional if there is exactly one admin; otherwise the admins are listed.
 * - The password is read from the environment, never stored anywhere else.
 * - All existing admin sessions are signed out.
 */
import { db } from '../src/server/db';
import { hashPassword } from '../src/server/auth';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.NEW_PASSWORD || '';

type Row = { id: string; email: string; username: string; role: string };
const admins = db.prepare("SELECT id, email, username, role FROM users WHERE role IN ('admin','staff') ORDER BY role, email").all() as Row[];

if (admins.length === 0) {
  console.error('No admin or staff accounts exist in this database.');
  process.exit(1);
}
const target = email ? admins.find((a) => a.email === email) : admins.filter((a) => a.role === 'admin').length === 1 ? admins.find((a) => a.role === 'admin') : undefined;
if (!target) {
  console.error(email ? `No admin/staff account with email ${email}.` : 'Several admins found. Set ADMIN_EMAIL to one of:');
  for (const a of admins) console.error(`  - ${a.email} (${a.role}, username: ${a.username})`);
  process.exit(1);
}
if (password.length < 10 || password.length > 128 || /^\d+$/.test(password)) {
  console.error('Set NEW_PASSWORD to a strong password (10+ characters, not only numbers).');
  process.exit(1);
}
db.prepare('UPDATE users SET password_hash = ?, oauth_provider = NULL, session_version = session_version + 1, failed_logins = 0, locked_until = NULL WHERE id = ?').run(hashPassword(password), target.id);
console.log(`Password reset for ${target.email}. All their old sessions are signed out. You can log in at /admin now.`);
