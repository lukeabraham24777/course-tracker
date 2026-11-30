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

## Host it for free (recommended: Oracle Cloud Always Free)

Everything (website, seat monitor, Postgres, HTTPS) runs on one always-on server via `docker compose`. Oracle's Always Free tier gives you a 2-CPU / 12 GB ARM VM at no cost, permanently, which is plenty.

1. **Create an Oracle Cloud account** at <https://www.oracle.com/cloud/free/>. They ask for a card to verify identity; Always Free resources are not charged.
2. **Create a VM:** Compute → Instances → Create instance.
   - Image: **Ubuntu 24.04**
   - Shape: **VM.Standard.A1.Flex** (Ampere), 2 OCPU, 12 GB. It's labelled "Always Free-eligible". If it says "out of capacity", try another availability domain or try again later. The AMD *VM.Standard.E2.1.Micro* also works, just slower to build.
   - Download the SSH private key.
3. **Open the web ports:** on the instance page, click the subnet → Default Security List → *Add Ingress Rules*: source `0.0.0.0/0`, TCP, destination ports `80,443`.
4. **SSH in and run the installer:**
   ```bash
   ssh -i your-key.key ubuntu@YOUR_SERVER_IP
   curl -fsSL https://raw.githubusercontent.com/lukeabraham24777/course-tracker/claude/beautiful-hawking-8na4vw/scripts/setup-server.sh | bash
   ```
   It installs Docker, opens the server firewall, asks for a hostname (the default `YOUR-IP.sslip.io` works instantly with free HTTPS; a free `*.duckdns.org` name is nicer) and your Gmail App Password, checks that Howdy answers from this server, then starts everything.
5. Open `https://your-hostname`, create your account, and use **Settings → Send test email**.

To update later, re-run the same command. Your `.env` and data are kept.

### Gmail App Password

Alerts are sent from a Gmail account over SMTP. Turn on 2-Step Verification, then create an App Password at <https://myaccount.google.com/apppasswords>. Mark the first alert "Not spam" so the rest reach your inbox and phone.

### If Howdy blocks your server

Howdy sits behind Cloudflare. Some datacenter IPs get a challenge page instead of data. The installer checks this, and the sidebar shows **Monitor offline** with the error. If it happens:
- Recreate the VM in a different Oracle region (new IP range), or
- Run the same `docker compose` stack on an always-on machine at home or on campus (home IPs aren't blocked), and expose it with a free [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) instead of opening ports.

### Why not Vercel/Render/Neon free tiers?

The monitor must run continuously. Render's free web services sleep after 15 minutes idle. Neon's free Postgres allows 100 compute-hours a month, and a database polled every 30 s never sleeps, so it would be suspended around day 16. One free VM avoids all of that.

## Local development

```bash
npm install
cp .env.example .env              # set DATABASE_URL to a local Postgres
npx prisma db push
npm run mock:seed                 # fake Howdy (set HOWDY_MOCK="1" in .env)
npm run worker                    # terminal 1: seat monitor
npm run dev                       # terminal 2: http://localhost:3000
npm run mock:open 31008           # flip a section open; the alert lands in data/outbox
npm test                          # unit + end-to-end pipeline tests (needs Postgres)
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `POLL_INTERVAL_SECONDS` | `30` | How often each term is re-checked. Lower means faster alerts and more load on Howdy. |
| `SCAN_TERMS` | auto | Comma-separated term codes (e.g. `202711`). Auto means current/upcoming College Station terms plus any term someone tracks. |
| `RUN_WORKER` | `0` (`1` in Docker) | Run the seat monitor inside the web server. Only one monitor is ever active; others stand by. |
| `HOWDY_BROWSER_FALLBACK` | `1` | Retry through headless Chromium on a Cloudflare challenge (needs `playwright`). |
| `HOWDY_MOCK` | `0` | Use the fake Howdy in `data/mock-howdy.json` (development). |
| `GOOGLE_CLIENT_ID/SECRET` | – | Optional "Continue with Google" sign-in. Email/password always works. |

Term codes: `YYYY` + season (`1` spring, `2` summer, `3` fall) + campus (`1` College Station, `2` Galveston, …). Example: `202711` = Spring 2027, College Station.

## How it works

- `src/lib/howdy.ts`: Howdy client (`/api/all-terms`, `/api/course-sections`, `/api/course-section-details`, `/api/section-meeting-times-with-profs`, `/api/section-attributes`) and field normalization.
- `src/lib/poller.ts`: fetches a whole term in one request, diffs it against the DB, and records `OPENED` / `CLOSED` / `INSTRUCTOR_CHANGED` / `REMOVED` events. It refuses to diff a suspiciously small response, so a Howdy hiccup never produces false alerts.
- `src/lib/notify.ts`: emails / Discord webhooks to everyone tracking the section, respecting their settings, with schedule-fit context.
- `src/lib/schedule.ts`: meeting-time parsing, conflict detection and the backtracking schedule generator.
- `src/lib/worker-loop.ts`: the loop, run inside the web server (`RUN_WORKER=1`) or standalone (`npm run worker`). A lease in the database guarantees only one monitor runs, so nobody gets duplicate emails.

Not affiliated with Texas A&M University.
