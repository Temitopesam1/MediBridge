import mongoose from 'mongoose';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const notFound = (what) => new HttpError(404, `We couldn't find that ${what}.`);

export function parse(schema, value) {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  throw new HttpError(400, 'Some details need another look.', fields);
}

export function objectId(value, what = 'item') {
  if (!mongoose.isObjectIdOrHexString(value)) throw notFound(what);
  return String(value);
}

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, fields: err.fields });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large. The limit is 5 MB.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request could not be read.' });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}

// Shared field shapes. Messages are written for the person filling in the form.
const text = (max, label) => z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(max, `Keep this under ${max} characters.`);
const optional = (max) => z.string().trim().max(max, `Keep this under ${max} characters.`).optional();
const list = (max = 20, len = 80) => z.array(z.string().trim().min(1).max(len)).max(max).default([]);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as 08:00.');
const date = z.iso.date({ error: 'Choose a date.' });
export const f = { text, optional, list, time, date };
