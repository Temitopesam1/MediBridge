# MediBridge

Care that reaches everyone. MediBridge brings patients, doctors and hospitals together in one app that works for all ages, and for people who can't see or hear well.

## What it does

- **Onboarding:** patients, doctors and hospitals each have their own sign-up. MediBridge admins check hospitals and independent doctors. An approved hospital checks its own doctors. Nobody is listed until they are approved.
- **Visits:** patients book 30-minute video, chat or in-person visits from a doctor's free times.
- **Chat:** private, live messages with pictures, PDFs and read receipts.
- **Video calls:** one to one, with live captions and chat beside the video.
- **Medicines:** daily schedule, reminders, a weekly record, refill warnings, and prescriptions from doctors.
- **Articles:** approved doctors, hospitals and admins can write, edit, publish and delete them. Anyone can read them.
- **Records:** visit notes, conditions, allergies, emergency contact and personal goals.

## Accessibility

The **Comfort** button is on every page. It offers four text sizes, light, dark and high-contrast colours, a simple view, extra line spacing, less movement, captions in every call, and sound on or off. Pages, articles and messages can be read aloud, and long text can be dictated. Alerts always appear on screen as well as making a sound.

`npm run test:e2e` checks the main pages against WCAG 2.2 A and AA rules with axe, in three looks. Automated checks find only some problems, so test with real users too.

## Run it

You need Node 22 and MongoDB.

```sh
npm install
cp .env.example .env      # set MONGODB_URI
npm run seed              # optional: made-up people to try it with
npm run dev               # http://localhost:5173
```

`npm run seed` needs an empty database and prints the demo sign-ins. It refuses to run in production.

To create the first real admin:

```sh
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a long password' npm run create-admin
```

## Test it

```sh
npm test                  # API tests, on a throwaway database
npx playwright install chromium
npm run test:e2e          # real-browser tests
```

Both use `mongodb://127.0.0.1:27017`. Set `TEST_MONGODB_URI` to use another server. They erase the `medibridge_test_*` and `medibridge_e2e` databases there.

## Put it online

`render.yaml` describes one web service that builds the client and serves everything. Set `MONGODB_URI` there. Video calls need HTTPS, which Render provides.

Before real patients use it:

- **Add a TURN server** (`TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`). Without one, calls fail on some mobile and office networks.
- **Run one instance.** Live messages and calls are coordinated in memory. More instances need a shared Socket.IO adapter.
- **Get advice on health-data law** where you operate, and agree how long to keep records.

## Good to know

- Captions use the browser's own speech recognition, in Chrome, Edge and Safari. The browser's maker may process the sound, so each speaker is asked first.
- Medicine reminders work while MediBridge is open in a browser.
- There is no email yet, so there are no password resets or email reminders.

## Layout

- `server/`: Express API, MongoDB models and Socket.IO
- `client/`: React app, built with Vite
- `e2e/`: browser tests
