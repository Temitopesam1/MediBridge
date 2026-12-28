import { ArrowRight, Captions, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ComfortControls, ReadPageButton } from '../comfort.jsx';
import { Button, Page } from '../ui.jsx';
import heroDoctor from '../photos/hero-doctor.webp';
import heroPatient from '../photos/hero-patient.webp';
import offerVideo from '../photos/offer-video.webp';
import offerChat from '../photos/offer-chat.webp';
import offerMedicine from '../photos/offer-medicine.webp';
import offerRead from '../photos/offer-read.webp';
import partnerDoctor from '../photos/partner-doctor.webp';
import partnerHospital from '../photos/partner-hospital.webp';

const OFFERS = [
  [offerVideo, 'See a doctor by video', 'Book a time that suits you and meet face to face from home.', '/doctors'],
  [offerChat, 'Or just type', 'Send messages, pictures and reports, and read the answers whenever you like.', '/doctors'],
  [offerMedicine, 'Keep track of medicine', 'See what to take today, get reminders, and know when to refill.', '/join/patient'],
  [offerRead, 'Read plain advice', 'Health articles from doctors, without the jargon. Every one can be read aloud.', '/articles'],
];

export default function Landing() {
  return (
    <Page title="Care that meets you where you are" hideTitle className="landing">
      <section className="hero">
        <svg className="hero-arches" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          {[560, 460, 360, 260].map((r) => <path key={r} d={`M${600 - r} 620V${620 - r * 0.15}A${r} ${r} 0 0 1 ${600 + r} ${620 - r * 0.15}V620Z`} />)}
        </svg>
        <div className="hero-words">
          <p className="hero-title" aria-hidden="true">Care that meets you where you are</p>
          <p className="lead">See a doctor by video or chat, keep on top of your medicine, and get health advice in plain words. Made to work for every age, and for people who can't see or hear well.</p>
          <div className="row"><Button to="/join" className="btn-big">Get started</Button><Button to="/doctors" kind="outline" className="btn-big" icon={Stethoscope}>Find a doctor</Button></div>
        </div>
        <div className="hero-call" role="img" aria-label="Example of a video visit: the doctor's words appear as large captions on the screen.">
          <img className="hero-face" src={heroDoctor} alt="" width="900" height="1000" fetchPriority="high" />
          <img className="hero-self" src={heroPatient} alt="" width="240" height="280" />
          <div className="hero-caption"><Captions aria-hidden="true" /><p>Your readings look much better. <mark>Keep taking one tablet each morning.</mark></p></div>
        </div>
      </section>

      <section className="fit" aria-labelledby="fit-title">
        <div>
          <h2 id="fit-title">Make it fit you</h2>
          <p>Try it now. Pick a text size or colours that are easy on your eyes, or have the page read to you. MediBridge remembers your choice.</p>
          <ReadPageButton label="Read this page to me" kind="outline" />
        </div>
        <div className="fit-panel"><ComfortControls /></div>
      </section>

      <section aria-labelledby="offer-title">
        <h2 id="offer-title">Everything in one place</h2>
        <ul className="offers">
          {OFFERS.map(([photo, title, text, to], i) => (
            <li key={title} className={`offer offer-photo tint-${i}`}><img src={photo} alt="" width="800" height="480" loading="lazy" /><h3><Link to={to}>{title}</Link></h3><p>{text}</p></li>
          ))}
        </ul>
      </section>

      <section className="partners" aria-labelledby="partner-title">
        <h2 id="partner-title">For the people who give care</h2>
        <div>
          <article><img src={partnerDoctor} alt="" width="1000" height="560" loading="lazy" /><h3>Doctors</h3><p>Set your own hours, meet patients by video or chat, prescribe and write notes. We check your licence before patients can book you.</p><Button to="/join/doctor" kind="outline" icon={ArrowRight}>Join as a doctor</Button></article>
          <article><img src={partnerHospital} alt="" width="1000" height="560" loading="lazy" /><h3>Hospitals and clinics</h3><p>List your hospital and its accessible facilities, and approve the doctors who work with you.</p><Button to="/join/hospital" kind="outline" icon={ArrowRight}>Register a hospital</Button></article>
        </div>
      </section>
    </Page>
  );
}
