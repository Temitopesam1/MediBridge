import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Markdown from 'react-markdown';
import { BookOpen, Pencil, PenLine, SearchX, Trash2 } from 'lucide-react';
import { api, useApi } from '../api.js';
import { ReadPageButton } from '../comfort.jsx';
import { useSession } from '../session.jsx';
import { CATEGORIES, showDate } from '../lib.js';
import { Button, Empty, Field, FormError, ListInput, Loading, Page, Status, useAct, useForm, useSay } from '../ui.jsx';
import { Pages, SearchBox, useFilters } from './Directory.jsx';
import heart from '../photos/topic-heart.webp';
import diabetes from '../photos/topic-diabetes.webp';
import mind from '../photos/topic-mind.webp';
import children from '../photos/topic-children.webp';
import olderAdults from '../photos/topic-older-adults.webp';
import pregnancy from '../photos/topic-pregnancy.webp';
import medicines from '../photos/topic-medicines.webp';
import hearingAndSight from '../photos/topic-hearing-and-sight.webp';
import everydayHealth from '../photos/topic-everyday-health.webp';

const PHOTOS = {
  Heart: heart, Diabetes: diabetes, Mind: mind, Children: children, 'Older adults': olderAdults,
  Pregnancy: pregnancy, Medicines: medicines, 'Hearing and sight': hearingAndSight, 'Everyday health': everydayHealth,
};

const Cover = ({ category }) => <div className="cover"><img src={PHOTOS[category] ?? everydayHealth} alt="" width="1000" height="480" /></div>;

const canWrite = (user) => user?.role === 'admin' || user?.doctor?.status === 'approved' || user?.hospital?.status === 'approved';

export function Articles() {
  const { user } = useSession();
  const { params, set, clear } = useFilters();
  const state = useApi(`/articles?${params}`);
  const writer = canWrite(user);
  const mine = useApi(writer ? '/articles/mine' : null);
  const category = params.get('category') ?? '';
  return (
    <Page title="Health articles" lead="Clear advice you can read, or listen to." actions={writer && <Button to="/articles/new" icon={PenLine}>Write an article</Button>}>
      {mine.data?.articles.length > 0 && (
        <section aria-labelledby="mine"><h2 id="mine">Your articles</h2>
          <ul className="rows">{mine.data.articles.map((a) => <li key={a.id}><Link to={`/articles/${a.id}`} className="grow">{a.title}</Link><Status value={a.status} /><Button kind="quiet" icon={Pencil} to={`/articles/${a.id}/edit`} aria-label={`Edit ${a.title}`}>Edit</Button></li>)}</ul>
        </section>
      )}
      <SearchBox label="Search articles" placeholder="Such as sleep, fever or tablets" {...{ params, set }} />
      <div className="topics" role="group" aria-label="Topics">
        {['', ...CATEGORIES].map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => set('category', c)}>{c || 'All topics'}</button>)}
      </div>
      <Loading of={state}>{({ articles, pages }) => (articles.length ? (
        <>
          <ul className="cards cards-3">{articles.map((a) => (
            <li key={a.id} className="card card-cover"><Cover category={a.category} /><div className="stack-s"><p className="eyebrow">{a.category} · {a.minutes} min read</p><h2><Link to={`/articles/${a.id}`}>{a.title}</Link></h2><p>{a.summary}</p></div></li>))}</ul>
          <Pages {...{ pages, params, set }} />
        </>
      ) : <Empty icon={SearchX} title="No articles match" action={<Button kind="outline" onClick={clear}>Show all articles</Button>} />)}</Loading>
    </Page>
  );
}

const HEADINGS = { h1: 'h2', h4: 'h3', h5: 'h3', h6: 'h3', img: () => null };

export function Article() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { ask } = useSay();
  const act = useAct();
  const state = useApi(`/articles/${id}`);
  const remove = async (title) => {
    if (!await ask({ title: 'Delete this article?', body: `"${title}" will be gone for good.`, yes: 'Delete article', danger: true })) return;
    if (await act(() => api(`/articles/${id}`, { method: 'DELETE' }), 'Article deleted.')) navigate('/articles');
  };
  return (
    <Loading of={state}>{({ article: a, canEdit }) => (
      <Page title={a.title} hideTitle className="reading">
        <article>
          <Cover category={a.category} />
          <div className="reading-body" id="reading">
            <p className="eyebrow">{a.category} · {a.minutes} min read {a.status === 'draft' && <Status value="draft" />}</p>
            <p className="reading-title" aria-hidden="true">{a.title}</p>
            <p className="lead">{a.summary}</p>
            <p className="muted">By {a.author?.name ?? 'MediBridge'}{a.author?.specialty && `, ${a.author.specialty}`}{a.publishedAt && ` · ${showDate(a.publishedAt)}`}</p>
            <div className="row"><ReadPageButton target="#reading" label="Listen to this article" kind="primary" />
              {canEdit && <><Button kind="outline" icon={Pencil} to={`/articles/${id}/edit`}>Edit</Button><Button kind="quiet" icon={Trash2} onClick={() => remove(a.title)}>Delete</Button></>}</div>
            <div className="prose"><Markdown components={HEADINGS}>{a.body}</Markdown></div>
            {a.sources?.length > 0 && <section className="sources"><h2>Where this comes from</h2><ul>{a.sources.map((s) => <li key={s}>{/^https?:\/\//.test(s) ? <a href={s} rel="noreferrer" target="_blank">{s}</a> : s}</li>)}</ul></section>}
            <p className="muted">This article is general information. It doesn't replace advice from your own doctor.</p>
            <Button to="/articles" kind="quiet" icon={BookOpen}>More articles</Button>
          </div>
        </article>
      </Page>
    )}</Loading>
  );
}

export function EditArticle() {
  const { id } = useParams();
  const state = useApi(id ? `/articles/${id}` : null);
  if (!id) return <ArticleForm />;
  return <Loading of={state}>{({ article }) => <ArticleForm article={article} />}</Loading>;
}

function ArticleForm({ article }) {
  const navigate = useNavigate();
  const [preview, setPreview] = useState(false);
  const f = useForm({ title: '', category: '', summary: '', body: '', sources: [], ...article }, async ({ title, category, summary, body, sources }, status) => {
    const saved = await api(article ? `/articles/${article.id}` : '/articles', { method: article ? 'PUT' : 'POST', body: { title, category, summary, body, sources, status } });
    navigate(`/articles/${saved.article.id}`, { replace: Boolean(article) });
  });
  return (
    <Page title={article ? 'Edit article' : 'Write an article'} className="narrow">
      <form {...f.form} className="card stack">
        <Field label="Title" {...f.field('title')} />
        <Field label="Topic" as="select" options={[['', 'Choose one'], ...CATEGORIES]} {...f.field('category')} />
        <Field label="Short summary" as="textarea" rows={2} hint="One or two plain sentences. Shown in the list." dictate {...f.field('summary')} />
        <Field label="Article" as="textarea" rows={16} hint="Start a line with ## for a heading, or - for a list." dictate {...f.field('body')} />
        <Button kind="quiet" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview'}</Button>
        {preview && <div className="prose preview" role="region" aria-label="Preview"><Markdown components={HEADINGS}>{f.values.body || '*Nothing to show yet.*'}</Markdown></div>}
        <ListInput label="Sources" optional hint="Where the facts come from, so readers can trust them." value={f.values.sources} onChange={(v) => f.set('sources', v)} />
        <FormError>{f.message}</FormError>
        <div className="row">
          <Button type="submit" busy={f.busy} value="published">{article?.status === 'published' ? 'Save changes' : 'Publish'}</Button>
          <Button type="submit" kind="outline" busy={f.busy} value="draft">{article?.status === 'published' ? 'Move back to draft' : 'Save draft'}</Button>
        </div>
      </form>
    </Page>
  );
}
