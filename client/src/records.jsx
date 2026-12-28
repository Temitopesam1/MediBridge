import { FileHeart } from 'lucide-react';
import { showDate } from './lib.js';
import { Empty } from './ui.jsx';

export const Notes = ({ notes }) => (notes.length ? (
  <ul className="cards">{notes.map((n) => (
    <li key={n.id} className="card stack-s"><h3>{showDate(n.createdAt)} <span className="muted">with {n.doctor?.name}</span></h3>
      <dl className="details details-tall"><div><dt>Symptoms</dt><dd>{n.symptoms}</dd></div><div><dt>Assessment</dt><dd>{n.diagnosis}</dd></div><div><dt>Advice</dt><dd>{n.advice}</dd></div></dl></li>))}</ul>
) : <Empty icon={FileHeart} title="No visit notes yet">Notes from finished visits are kept here.</Empty>);
