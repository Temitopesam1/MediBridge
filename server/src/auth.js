import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Session, User } from './models.js';
import { HttpError } from './http.js';

const COOKIE = 'mb_session';
const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const hashPassword = (password) => bcrypt.hash(password, 11);

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomUUID(), 11);
export async function checkPassword(user, password) {
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  return Boolean(user) && ok;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

export async function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  await Session.create({ tokenHash: hash(token), user: user._id, expiresAt: new Date(Date.now() + LIFETIME_MS) });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: LIFETIME_MS });
}

const readToken = (header = '') => header.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

export async function endSession(req, res) {
  const token = readToken(req.headers.cookie);
  if (token) await Session.deleteOne({ tokenHash: hash(token) });
  res.clearCookie(COOKIE, cookieOptions());
}

export async function userFromCookie(header) {
  const token = readToken(header);
  if (!token) return null;
  const session = await Session.findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  return User.findOne({ _id: session.user, deletedAt: null });
}

export async function loadUser(req, res, next) {
  req.user = await userFromCookie(req.headers.cookie);
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) throw new HttpError(401, 'Please sign in to continue.');
  if (roles.length && !roles.includes(req.user.role)) throw new HttpError(403, "Your account can't do that.");
  next();
};

// SameSite cookies already block most cross-site writes. This closes the rest.
export function sameOrigin(headers) {
  const { origin, host } = headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function guardOrigin(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameOrigin(req.headers)) {
    throw new HttpError(403, 'That request came from another site.');
  }
  next();
}
