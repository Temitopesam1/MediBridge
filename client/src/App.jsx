import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ComfortProvider } from './comfort.jsx';
import { CallProvider } from './call.jsx';
import { Layout } from './layout.jsx';
import { Reminders } from './reminders.jsx';
import { Private, SessionProvider, useSession } from './session.jsx';
import { Button, MessagesProvider, Page } from './ui.jsx';
import Landing from './pages/Landing.jsx';

const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const Login = page(() => import('./pages/Join.jsx'), 'Login');
const JoinChoice = page(() => import('./pages/Join.jsx'), 'JoinChoice');
const JoinForm = page(() => import('./pages/Join.jsx'), 'JoinForm');
const Doctors = page(() => import('./pages/Directory.jsx'), 'Doctors');
const Doctor = page(() => import('./pages/Directory.jsx'), 'Doctor');
const Hospitals = page(() => import('./pages/Directory.jsx'), 'Hospitals');
const Articles = page(() => import('./pages/Articles.jsx'), 'Articles');
const Article = page(() => import('./pages/Articles.jsx'), 'Article');
const EditArticle = page(() => import('./pages/Articles.jsx'), 'EditArticle');
const Home = page(() => import('./pages/Home.jsx'));
const Messages = page(() => import('./pages/Messages.jsx'));
const Visits = page(() => import('./pages/Visits.jsx'));
const Medicines = page(() => import('./pages/Medicines.jsx'));
const Health = page(() => import('./pages/Health.jsx'));
const Patients = page(() => import('./pages/Patients.jsx'), 'Patients');
const Patient = page(() => import('./pages/Patients.jsx'), 'Patient');
const Settings = page(() => import('./pages/Settings.jsx'));

const only = (roles, element) => <Private roles={roles}>{element}</Private>;

function Front() {
  const { user } = useSession();
  return user ? <Navigate to="/home" replace /> : <Landing />;
}

const Missing = () => <Page title="We can't find that page" lead="It may have moved, or the link may be wrong."><Button to="/">Go to the home page</Button></Page>;
const Wait = () => <div className="loading" role="status"><span className="sr-only">Loading</span><i /><i /><i /></div>;

export default function App() {
  return (
    <ComfortProvider>
      <MessagesProvider>
        <SessionProvider>
          <CallProvider>
            <Layout>
              <Reminders />
              <Suspense fallback={<Wait />}>
                <Routes>
                  <Route path="/" element={<Front />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/join" element={<JoinChoice />} />
                  <Route path="/join/:role" element={<JoinForm />} />
                  <Route path="/doctors" element={<Doctors />} />
                  <Route path="/doctors/:id" element={<Doctor />} />
                  <Route path="/hospitals" element={<Hospitals />} />
                  <Route path="/articles" element={<Articles />} />
                  <Route path="/articles/new" element={only(['doctor', 'hospital', 'admin'], <EditArticle />)} />
                  <Route path="/articles/:id" element={<Article />} />
                  <Route path="/articles/:id/edit" element={only(['doctor', 'hospital', 'admin'], <EditArticle />)} />
                  <Route path="/home" element={only(null, <Home />)} />
                  <Route path="/messages/:id?" element={only(['patient', 'doctor'], <Messages />)} />
                  <Route path="/visits" element={only(['patient', 'doctor'], <Visits />)} />
                  <Route path="/medicines" element={only(['patient'], <Medicines />)} />
                  <Route path="/health" element={only(['patient'], <Health />)} />
                  <Route path="/patients" element={only(['doctor'], <Patients />)} />
                  <Route path="/patients/:id" element={only(['doctor'], <Patient />)} />
                  <Route path="/settings" element={only(null, <Settings />)} />
                  <Route path="*" element={<Missing />} />
                </Routes>
              </Suspense>
            </Layout>
          </CallProvider>
        </SessionProvider>
      </MessagesProvider>
    </ComfortProvider>
  );
}
