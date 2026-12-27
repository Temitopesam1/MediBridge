import { Router } from 'express';
import { z } from 'zod';
import { Article } from '../models.js';
import { HttpError, escapeRegex, f, notFound, objectId, parse } from '../http.js';
import { requireRole } from '../auth.js';
import * as view from '../views.js';

export const articles = Router();
export const CATEGORIES = ['Heart', 'Diabetes', 'Mind', 'Children', 'Older adults', 'Pregnancy', 'Medicines', 'Hearing and sight', 'Everyday health'];
const PAGE = 24;

const articleInput = z.object({
  title: f.text(150, 'a title'),
  summary: f.text(400, 'a short summary'),
  body: f.text(40_000, 'the article'),
  category: z.enum(CATEGORIES, { error: 'Choose a topic.' }),
  sources: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
  status: z.enum(['draft', 'published']).default('draft'),
});

const requireAuthor = [requireRole('doctor', 'hospital', 'admin'), async (req, res, next) => {
  const { role, doctor } = req.user;
  if (role === 'doctor' && doctor.status !== 'approved') throw new HttpError(403, 'You can write articles once your licence is approved.');
  if (role === 'hospital') {
    await req.user.populate('hospital');
    if (req.user.hospital.status !== 'approved') throw new HttpError(403, 'You can write articles once your hospital is approved.');
  }
  next();
}];

async function editable(req) {
  const article = await Article.findById(objectId(req.params.id, 'article')).populate('author');
  if (!article) throw notFound('article');
  if (req.user.role !== 'admin' && !article.author?._id.equals(req.user._id)) throw new HttpError(403, 'Only the author can change this article.');
  return article;
}

articles.get('/articles', async (req, res) => {
  const { q, category, page } = parse(z.object({
    q: z.string().trim().max(80).optional(), category: z.string().max(60).optional(), page: z.coerce.number().int().min(1).max(1000).default(1),
  }), req.query);
  const filter = { status: 'published' };
  if (category) filter.category = category;
  if (q) {
    const match = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: match }, { summary: match }, { body: match }];
  }
  const [found, total] = await Promise.all([
    Article.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).populate('author'), Article.countDocuments(filter),
  ]);
  res.json({ articles: found.map((a) => view.article(a)), total, pages: Math.ceil(total / PAGE), categories: CATEGORIES });
});

articles.get('/articles/mine', requireAuthor, async (req, res) => {
  const found = await Article.find({ author: req.user._id }).sort({ updatedAt: -1 }).populate('author');
  res.json({ articles: found.map((a) => view.article(a)) });
});

articles.get('/articles/:id', async (req, res) => {
  const article = await Article.findById(objectId(req.params.id, 'article')).populate('author');
  const canEdit = Boolean(article && req.user && (req.user.role === 'admin' || article.author?._id.equals(req.user._id)));
  if (!article || (article.status === 'draft' && !canEdit)) throw notFound('article');
  res.json({ article: view.article(article, { full: true }), canEdit });
});

articles.post('/articles', requireAuthor, async (req, res) => {
  const data = parse(articleInput, req.body);
  const article = await Article.create({ ...data, author: req.user._id, publishedAt: data.status === 'published' ? new Date() : undefined });
  res.status(201).json({ article: view.article(await article.populate('author'), { full: true }) });
});

articles.put('/articles/:id', requireAuthor, async (req, res) => {
  const article = await editable(req);
  article.set(parse(articleInput, req.body));
  if (article.status === 'published') article.publishedAt ??= new Date();
  await article.save();
  res.json({ article: view.article(article, { full: true }) });
});

articles.delete('/articles/:id', requireAuthor, async (req, res) => {
  await (await editable(req)).deleteOne();
  res.status(204).end();
});
