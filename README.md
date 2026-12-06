# Booking System

> Room reservations and executive meeting scheduling in one self-hosted app, with Outlook calendar sync and a zero-setup demo mode.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Microsoft Graph](https://img.shields.io/badge/Microsoft%20Graph-API-0078D4?logo=microsoft)
![License](https://img.shields.io/badge/license-MIT-green)

**[Quick start](#quick-start)** · **[Architecture](#architecture)** · **[Features](#features)**

---

## Overview

A self-hosted booking platform with two connected tools:

1. **Classroom / facility reservations** — visitors see room availability on a calendar and submit booking requests. Staff log into a receptionist dashboard to approve or reject requests, view all bookings on a calendar, and read reports.
2. **Meeting scheduling** — visitors request a meeting with an executive, the assistant confirms it (online link or in-person location), and the meeting is placed on the host's Outlook calendar. Includes a daily "next-day schedule" digest email.

Email, calendar, and list logging are powered by the **Microsoft Graph API** (Outlook / Teams / SharePoint). A **demo mode** lets the whole app run without any Microsoft account by simulating those integrations and capturing emails in an in-app outbox.

---

## Architecture

```mermaid
flowchart TD
    V[Visitor] --> UI
    R[Receptionist] --> UI
    A[Assistant] --> UI

    subgraph APP[Next.js 16 app on a Node server]
        UI[Pages and UI<br/>React + FullCalendar] --> API[API routes<br/>auth, bookings, meet]
        API --> SVC[Service layer<br/>db, email, meetings]
    end

    SVC --> DB[(data.json<br/>swappable store)]
    SVC --> MS[Microsoft Graph API<br/>Mail, Outlook, SharePoint]
    SVC -.demo mode.-> OUT[Demo outbox<br/>captured emails]
```

### Room booking flow

```mermaid
flowchart LR
    A[Visitor picks a room] --> B[Checks availability calendar]
    B --> C[Submits booking request]
    C --> D{Receptionist review}
    D -->|Accept| E[Approval email sent]
    D -->|Reject with reason| F[Rejection email sent]
    E --> G[Booking appears on room calendar]
```

### Meeting scheduling flow

```mermaid
sequenceDiagram
    actor Guest
    participant App as Booking app
    participant Graph as Microsoft Graph
    actor Assistant

    Guest->>App: Request a 30-minute slot
    App->>Graph: Read host Free/Busy
    Graph-->>App: Available slots
    App->>Assistant: Approval request
    Assistant->>App: Accept (online link or location) or decline
    App->>Graph: Create Outlook event
    App->>Guest: Confirmation email
    Note over App,Assistant: Daily digest of next-day schedule at 4:45 PM
```

---

## Features

### Classroom booking
- Public room catalog with capacity and description
- Live availability calendar per room
- Booking request form (name, email, phone, purpose, attendees)
- Receptionist dashboard: pending requests, full room calendar, analytics
- Accept / reject with an optional reason
- Automatic approval and rejection emails

### Meeting scheduling
- Public meeting request form with 30-minute time slots
- Outlook Free/Busy aware availability (via Microsoft Graph)
- Current day, next day, and Fridays automatically blocked for public requests
- Assistant portal to accept (with online link or in-person location) or decline
- Assistant can schedule a meeting directly (immediately approved)
- Confirmation emails to guest + assistant
- Optional SharePoint List logging
- Automatic daily digest of the next day's schedule (4:45 PM local time)

### Demo mode
- No Microsoft credentials required
- Emails are captured in a **demo outbox** instead of being sent
- Calendar / Teams / SharePoint actions are simulated
- `/demo` control room to view captured emails and trigger the daily digest

---

## Tech stack

- **Next.js 16** (App Router) + **React 19**
- **FullCalendar** for calendar views
- **lucide-react** for icons
- **Microsoft Graph API** over OAuth2 client-credentials flow (no SMTP)
- **JSON file storage** (`data.json`) — zero-database setup, ideal for a single Node server

> The JSON store is intentionally simple. It keeps the project easy to run and is fine for a single-instance deployment. For multi-instance/serverless hosting, swap `src/lib/db.js` for a real database (a reference `supabase_schema.sql` is included).

---

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file
copy .env.example .env.local     # Windows
# cp .env.example .env.local     # macOS / Linux

# 3. Run the dev server
npm run dev
```

Open http://localhost:3000

### Try it instantly with demo mode

In `.env.local`:

```env
DEMO_MODE=true
NEXT_PUBLIC_DEMO_MODE=true
```

Then restart. Nothing is sent to Microsoft; emails appear at http://localhost:3000/demo.

---

## Environment variables

Copy `.env.example` to `.env.local`. The important groups:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_ORG_NAME` / `NEXT_PUBLIC_ORG_SHORT_NAME` | Branding shown in the UI and emails |
| `NEXT_PUBLIC_CONTACT_EMAIL` / `NEXT_PUBLIC_WEBSITE` | Contact details in email footers |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Receptionist dashboard login (change in production) |
| `AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` | Azure AD app for Microsoft Graph |
| `MS365_EMAIL` | Mailbox used to send email |
| `MS365_MEETING_HOST_EMAIL` | Mailbox whose Outlook calendar is booked |
| `MS365_ASSISTANT_EMAIL` | Assistant who receives approval requests |
| `MEETING_*` | Host name/title, timezone, working hours and days |
| `SHAREPOINT_SITE_ID` / `SHAREPOINT_LIST_ID` | Optional SharePoint list logging |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | Run without Microsoft (see above) |

> Never commit `.env.local`. It is already ignored by `.gitignore`.

---

## Microsoft Graph setup

1. In **Azure Portal → Microsoft Entra ID → App registrations**, create an app.
2. Add **Application permissions** and grant **admin consent**:
   - `Mail.Send` — send confirmation emails
   - `Calendars.ReadWrite` — read Free/Busy and create calendar events
   - `Sites.ReadWrite.All` — only if you use SharePoint list logging
3. Create a **client secret** and copy the tenant ID, client ID, and secret into `.env.local`.
4. Set `MS365_EMAIL`, `MS365_MEETING_HOST_EMAIL`, and `MS365_ASSISTANT_EMAIL`.

Test the setup:

```bash
npm run test:email
```

---

## Project structure

```
src/
  app/
    page.js                 Public room booking
    admin/                  Receptionist dashboard + login
    meet/                   Public meeting request + assistant portal
    demo/                   Demo control room (emails outbox)
    api/
      auth/                 Admin login/logout
      bookings/             Booking CRUD + accept/reject + custom email
      meet/                 Availability, booking, requests, daily digest
      demo/outbox/          Captured demo emails
  components/               Booking modal, calendar, dashboard widgets
  lib/
    branding.js             Central branding config
    db.js                   JSON file data store (+ outbox + seed)
    emailService.js         Microsoft Graph email (or demo outbox)
    microsoftMeetingService.js  Outlook / Teams / SharePoint meeting logic
public/                     Static assets
supabase_schema.sql         Optional reference schema for Supabase
test-email.js               Graph email connectivity test
```

---

## Deployment notes

This app uses **API routes** and a **file-based data store**, so it needs a **persistent Node.js host** (a VPS, Docker, Render/Railway with a disk, etc.).

- Static hosting (GitHub Pages) and most serverless platforms are **not** suitable without changing `src/lib/db.js` to a real database.
- If you deploy behind a LAN, add your host to `allowedDevOrigins` in `next.config.mjs`.

### Seed data (optional)

If a `seed.json` file exists when the app first starts, its contents initialize `data.json`. This is handy for demos. The file is never overwritten after first run; delete `data.json` to re-seed.

---

## Security notes

This project is a starter, not a hardened product:

- The admin login is a single username/password with a cookie session. Replace it with real authentication (e.g. Auth.js, Clerk, or your SSO) before public use.
- The JSON data store has no concurrency control. Use a real database for production traffic.
- Rotate any credentials that were ever placed in a committed file.

---

## Roadmap

- [ ] Replace JSON store with Postgres / Supabase (schema already in `supabase_schema.sql`)
- [ ] Real authentication (Auth.js) with roles
- [ ] `.ics` calendar download for guests
- [ ] Rate limiting and spam protection on public forms
- [ ] Docker image and `docker-compose.yml`
- [ ] Automated tests for availability and double-booking logic
- [ ] GitHub Actions CI (lint + build)

## Contributing

Issues and pull requests are welcome. Please open an issue first to discuss larger changes.

## License

MIT
