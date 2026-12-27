// Creates the first MediBridge admin, who approves hospitals and independent doctors.
// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... npm run create-admin
import { connect, disconnect } from './db.js';
import { hashPassword } from './auth.js';
import { User } from './models.js';

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name = 'MediBridge admin' } = process.env;
if (!email || !password || password.length < 10) {
  console.error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 10 characters.');
  process.exit(1);
}
await connect();
if (await User.exists({ email: email.toLowerCase() })) {
  console.error('That email already has an account.');
  process.exitCode = 1;
} else {
  await User.create({ role: 'admin', name, email, passwordHash: await hashPassword(password) });
  console.log('Admin account created.');
}
await disconnect();
