import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Accessibility, BookOpen, CalendarDays, ClipboardCheck, HeartPulse, House, LogOut, Menu, MessagesSquare, Pill, Settings, Stethoscope, Users } from 'lucide-react';
import { ReadPageButton, useComfort } from './comfort.jsx';
import { useSession } from './session.jsx';
import { Avatar, Button, Dialog } from './ui.jsx';

const HOME = ['/home', 'Home', House];
const ARTICLES = ['/articles', 'Articles', BookOpen];
const MENUS = {
  patient: [HOME, ['/doctors', 'Doctors', Stethoscope], ['/messages', 'Messages', MessagesSquare], ['/medicines', 'Medicines', Pill], ['/visits', 'Visits', CalendarDays], ['/health', 'My health', HeartPulse], ARTICLES],
  doctor: [HOME, ['/visits', 'Visits', CalendarDays], ['/messages', 'Messages', MessagesSquare], ['/patients', 'Patients', Users], ARTICLES],
  hospital: [HOME, ARTICLES],
  admin: [['/home', 'Approvals', ClipboardCheck], ARTICLES],
};

export const Logo = () => (
  <span className="logo">
    <svg viewBox="0 0 48 40" aria-hidden="true"><path className="logo-arch" d="M4 36V24a20 20 0 0 1 40 0v12" /><path className="logo-plus" d="M24 16v18M15 25h18" /></svg>
    MediBridge
  </span>
);

function Tools() {
  const { open } = useComfort();
  return <div className="tools"><ReadPageButton /><Button kind="quiet" icon={Accessibility} onClick={open}>Comfort</Button></div>;
}

const Item = ({ to, label, icon: Icon, onClick }) => <NavLink to={to} onClick={onClick}><Icon aria-hidden="true" /><span>{label}</span></NavLink>;

export function Layout({ children }) {
  const { user, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const bigText = Number(useComfort().settings.text) >= 3;
  const skip = <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); document.getElementById('main').focus(); }}>Skip to main content</a>;

  if (!user) {
    return (
      <div className="public">
        {skip}
        <header className="top">
          <Link to="/" aria-label="MediBridge home"><Logo /></Link>
          <nav aria-label="Main"><NavLink to="/doctors">Doctors</NavLink><NavLink to="/hospitals">Hospitals</NavLink><NavLink to="/articles">Articles</NavLink></nav>
          <Tools />
          {user === null && <div className="row"><Button kind="quiet" to="/login">Sign in</Button><Button to="/join">Join</Button></div>}
        </header>
        <main id="main" tabIndex={-1}>{children}</main>
        <footer className="foot">
          <Logo />
          <p>MediBridge does not replace emergency care. In an emergency, call your local emergency number.</p>
          <p>Photographs from Pexels. The people shown are not MediBridge doctors or patients.</p>
          <nav aria-label="Footer"><Link to="/join/doctor">For doctors</Link><Link to="/join/hospital">For hospitals</Link><Link to="/articles">Health articles</Link></nav>
        </footer>
      </div>
    );
  }

  const menu = MENUS[user.role];
  // Fewer, wider tabs when text is large, so their labels stay readable.
  const tabs = menu.slice(0, bigText ? 2 : 4);
  const rest = menu.slice(tabs.length);
  const account = (close) => (
    <>
      <Item to="/settings" label="Settings" icon={Settings} onClick={close} />
      <button type="button" onClick={signOut}><LogOut aria-hidden="true" /><span>Sign out</span></button>
    </>
  );
  return (
    <div className="app">
      {skip}
      <aside className="side">
        <Link to="/home" aria-label="MediBridge home"><Logo /></Link>
        <nav aria-label="Main">{menu.map(([to, label, icon]) => <Item key={to} {...{ to, label, icon }} />)}</nav>
        <div className="side-foot">{account()}<p className="side-who"><Avatar name={user.name} size="sm" /> {user.name}</p></div>
      </aside>
      <div className="app-main">
        <header className="bar"><Link to="/home" className="bar-logo" aria-label="MediBridge home"><Logo /></Link><Tools /></header>
        <main id="main" tabIndex={-1} className={pathname.startsWith('/messages') ? 'main-flush' : ''}>{children}</main>
      </div>
      <nav className={`tabs ${bigText ? 'tabs-big' : ''}`} aria-label="Main">
        {tabs.map(([to, label, icon]) => <Item key={to} {...{ to, label, icon }} />)}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Menu aria-hidden="true" /><span>More</span></button>
      </nav>
      <Dialog open={open} onClose={() => setOpen(false)} title="More" side>
        <nav className="more" aria-label="More">{rest.map(([to, label, icon]) => <Item key={to} {...{ to, label, icon }} onClick={() => setOpen(false)} />)}{account(() => setOpen(false))}</nav>
      </Dialog>
    </div>
  );
}
