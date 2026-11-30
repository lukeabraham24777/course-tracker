# Course Tracker: Texas A&M seat alerts

A self-hosted clone of [AggieSeek](https://aggieseek.net) with two additions:

- **Instant email alerts**: a background worker re-checks every section in the term against TAMU's public Howdy class search (every 30 s by default). The moment a section you track goes from **Closed to Open**, you get an email with a link to register. Alerts go out in the same cycle the change is detected.
- **Experimental schedules**: build what-if schedules from the sections you want. You get a weekly calendar, time-conflict detection, live open/closed status, credit-hour totals, a "track all closed sections" button, and a generator that lists every conflict-free combination of a set of courses. Alert emails say which of your schedules contain the section and whether it still fits.

## Features (matching the AggieSeek dashboard)

| AggieSeek | Here |
|---|---|
| Dashboard "Your Courses" cards (course, title, instructor, section, open/closed, CRN, delete) | ✅ plus meeting times, seats (when Howdy gives them), "opened X ago" |
| Add by CRN (5-digit input) | ✅ |
| Search by term → subject → course, paginated, track/untrack | ✅ plus keyword/CRN/instructor search and an "open only" filter |
| Section page (description, schedule day boxes, attributes, instructors, credit hours, method, # students watching, Track button) | ✅ plus status history and "add to schedule" |
| Instructor page | ✅ |
| Settings: notification toggles (open / close / instructor change), email, Discord webhooks, profile, account | ✅ plus "send test email" and a recent-notifications log with delivery latency |
| Feedback page | ✅ |
| SMS | ❌ not included (needs a paid SMS provider). Email arrives on your phone anyway. |
| — | Experimental schedules and the schedule generator |
| — | Live monitor health in the sidebar ("Monitoring live, last check 4s ago") |

## Quick start

```bash
npm install
cp .env.example .env        # then edit it (see below)
npx prisma db push
npm run build
npm start                   # web app on http://localhost:3000
npm run worker              # in a second terminal: the seat monitor
```

The **worker must be running** for alerts. It imports each active term on its first run, so the first cycle is slower.

### Email setup (Gmail)

1. Turn on 2-Step Verification on the Google account that will send alerts.
2. Create an App Password at <https://myaccount.google.com/apppasswords>.
3. In `.env`:
   ```
   SMTP_HOST="smtp.gmail.com"
   SMTP_PORT="465"
   SMTP_USER="you@gmail.com"
   SMTP_PASS="xxxx xxxx xxxx xxxx"
   EMAIL_FROM="Course Tracker <you@gmail.com>"
   ```
4. Restart, then use **Settings → Send test email**. Mark it "Not spam" and add the sender to your contacts so alerts reach your inbox and phone notifications.

If SMTP isn't configured, emails are written to `data/outbox/` instead. The UI warns you when this is the case.

### Where to run it (important)

Howdy sits behind Cloudflare. **Requests from residential, campus or most VPS IPs work. Some cloud/datacenter IPs get a Cloudflare challenge** (403 "Just a moment…"). When that happens the worker logs the error and the sidebar shows **Monitor offline**, so you always know whether you're covered.

Good options:
- An always-on machine on a home or campus network (old laptop, Raspberry Pi, desktop) using `docker compose up -d`.
- A small VPS. Check it with `npm run worker:once` first.
- Optional fallback: `npm i playwright && npx playwright install chromium` and keep `HOWDY_BROWSER_FALLBACK=1`. The worker then retries blocked requests through headless Chromium. This helps with JavaScript challenges but not with hard IP blocks.

Serverless hosts (e.g. Vercel) aren't suitable for the worker because it needs to run continuously.

### Docker

```bash
cp .env.example .env   # edit it
docker compose up -d --build
```

This runs `web` (port 3000) and `worker`, sharing the SQLite database in `./data`.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `POLL_INTERVAL_SECONDS` | `30` | How often each term is re-checked. Lower means faster alerts and more load on Howdy. |
| `SCAN_TERMS` | auto | Comma-separated term codes (e.g. `202711`). Auto means current/upcoming College Station terms plus any term someone tracks. |
| `HOWDY_BROWSER_FALLBACK` | `1` | Retry through headless Chromium on a Cloudflare challenge (needs `playwright`). |
| `HOWDY_MOCK` | `0` | Use the fake Howdy in `data/mock-howdy.json` (development). |
| `GOOGLE_CLIENT_ID/SECRET` | – | Optional "Continue with Google" sign-in. Email/password always works. |

Term codes: `YYYY` + season (`1` spring, `2` summer, `3` fall) + campus (`1` College Station, `2` Galveston, …). Example: `202711` = Spring 2027, College Station.

## How it works

- `src/lib/howdy.ts`: Howdy client (`/api/all-terms`, `/api/course-sections`, `/api/course-section-details`, `/api/section-meeting-times-with-profs`, `/api/section-attributes`) and field normalization.
- `src/lib/poller.ts`: fetches a whole term in one request, diffs it against the DB, and records `OPENED` / `CLOSED` / `INSTRUCTOR_CHANGED` / `REMOVED` events. It refuses to diff a suspiciously small response, so a Howdy hiccup never produces false alerts.
- `src/lib/notify.ts`: emails / Discord webhooks to everyone tracking the section, respecting their settings, with schedule-fit context.
- `src/lib/schedule.ts`: meeting-time parsing, conflict detection and the backtracking schedule generator.
- `scripts/worker.ts`: the loop.

## Development

```bash
# fake Howdy for local testing
sed -i 's/HOWDY_MOCK="0"/HOWDY_MOCK="1"/' .env
npm run mock:seed
npm run worker            # terminal 1
npm run dev               # terminal 2
npm run mock:open 31008   # flip a section open; watch the alert appear in data/outbox
npm test                  # unit + end-to-end pipeline tests
```

Not affiliated with Texas A&M University.
