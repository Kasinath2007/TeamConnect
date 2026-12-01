# Team Connect

> An internal organization workspace for building small, accountable teams, coordinating projects and roles, and collaborating live through chat, events and video meetings.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Backend-3FCF8E?logo=supabase&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

## Overview

TeamConnect gives an organization one place to manage members, teams, projects and organizational roles. Two strictly separated user types use it:

- **Administrators** manage the full directory of members, teams, projects and roles, control website branding and the login page appearance, moderate chat, and review audit history.
- **Members** self-register with a `TC###` Member ID (for example `TC001`), join an available team, track their projects and roles, manage their profile, and collaborate in real time.

Rules such as team capacity and one-team-per-member are enforced in PostgreSQL (constraints, RLS policies and RPC functions) and in Supabase Edge Functions, not just in the UI.

## Features

**Members & teams**
- Self-registration with a validated `TC[0-9]{3}` Member ID; members can never sign up as admins
- Separate Admin (email) and Member (Member ID) login tabs, plus password reset
- Teams with active/inactive status and a capacity of 1–5 members; each member belongs to at most one team
- Team joins and assignments run atomically through database RPCs
- Member, team, project and role directories with detail pages
- Profile photos with in-browser cropping, stored privately and served through signed URLs
- Required GitHub and LinkedIn profile links with format validation

**Communication**
- Real-time All Members group chat with admin moderation
- Private one-to-one messaging, with audited admin access
- Online/offline presence tracking
- In-app notifications with per-user preferences, including delivery of notifications missed while offline

**Events & meetings**
- Event management with automatic reminders (7 days before, 2 days before and the night before) and a manual WhatsApp reminder option
- Video meetings powered by LiveKit: scheduled or instant meetings, locking, optional waiting room, invitations, in-meeting chat, and workspace / team / invited-only scope
- A floating meeting bar that stays visible while you navigate the app

**Administration & governance**
- Admin Control Panel for members, teams, projects, team leaders, organizational roles, member photos, website branding and login page appearance
- Admin dashboard and private-message audit page
- Login history and activity logs with audit triggers
- Manual history deletion (with its own audit trail) and scheduled automatic cleanup
- Automatic daily chat backups with a 7-day retention window
- Light and dark theme, saved per user

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, React Router 7, Tailwind CSS 3, Lucide icons |
| Build tooling | Vite 6, ESLint 9 |
| Backend | Supabase (PostgreSQL, Auth, Realtime, Storage, Row Level Security) |
| Server-side logic | Supabase Edge Functions (Deno) |
| Video meetings | LiveKit (`livekit-client` in the browser, `livekit-server-sdk` in the token function) |
| Scheduling | `pg_cron` jobs for cleanup, presence and event automation |
| Hosting | Vercel (SPA rewrites configured in `vercel.json`) |

## Project Structure

```
TeamConnect/
├── public/                    # Favicons, logos and static images
├── src/
│   ├── components/
│   │   ├── admin/             # Audit, history and member-management panels
│   │   ├── auth/              # ProtectedRoute (role-based route guard)
│   │   ├── chat/              # Group chat, private chat, chat backup
│   │   ├── layout/            # Navbar, Sidebar, Layout, notifications
│   │   ├── meetings/          # LiveKit room, meeting creation, floating bar
│   │   └── ui/                # Reusable UI kit (Button, Modal, Card, Avatar...)
│   ├── context/               # Auth, Branding, Theme, Presence, Notifications, Meetings
│   ├── hooks/                 # useAuth, useTheme, usePresence, useNotifications...
│   ├── lib/supabase.ts        # Supabase client
│   ├── pages/                 # Route-level pages (lazy-loaded)
│   ├── services/              # Data access (teamconnect.ts, meetings.ts)
│   ├── types/                 # Shared TypeScript types
│   └── utils/                 # Validation helpers
├── supabase/
│   ├── functions/             # Edge Functions (see below)
│   └── migrations/            # SQL migrations
├── PRODUCT.md                 # Product and design notes
├── vercel.json                # Vercel build and SPA rewrite config
└── vite.config.ts
```

### Edge Functions

| Function | Purpose |
|---|---|
| `member-signup` | Server-side member registration (always assigns the `member` role) |
| `member-login` | Member ID based login |
| `record-login` | Records login history |
| `admin-manage-member` | Privileged member and account management |
| `admin-delete-history` | Admin deletion of login/activity history, with audit |
| `cleanup-audit-history` | Scheduled cleanup of audit history |
| `chat-backup` | Scheduled chat backups |
| `process-event-reminders` | Sends scheduled event reminders |
| `livekit-token` | Issues LiveKit access tokens for meetings |

## Pages and Routes

| Route | Access | Description |
|---|---|---|
| `/login`, `/signup`, `/reset-password` | Public | Authentication |
| `/admin`, `/admin/control`, `/admin/private-audit` | Admin | Dashboard, control panel, private-message audit |
| `/member` | Member | Member dashboard |
| `/members`, `/teams`, `/projects`, `/roles` (+ `/:id`) | Signed in | Directories and detail pages |
| `/chat` | Signed in | Group chat |
| `/events` | Signed in | Events and reminders |
| `/meetings`, `/meetings/:roomName` | Signed in | Video meetings |
| `/about` | Signed in | About page |

## Getting Started

### Prerequisites

- Node.js 18 or newer and npm
- A [Supabase](https://supabase.com) project
- The [Supabase CLI](https://supabase.com/docs/guides/cli) (to apply migrations and deploy functions)
- A [LiveKit](https://livekit.io) project (only needed for video meetings)

### 1. Clone and install

```bash
git clone https://github.com/Kasinath2007/TeamConnect.git
cd TeamConnect
npm install
```

### 2. Configure environment variables

Create a `.env.local` file in the project root:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

Only public keys belong here. Never put the `service_role` key in the frontend.

### 3. Set up the database

Link your Supabase project and apply the migrations in `supabase/migrations/`:

```bash
supabase link --project-ref your-project-ref
supabase db push
```

> The migrations build on the core schema (`profiles`, `teams`, `team_members`, `projects`, `group_messages`, `app_settings` and related tables). Make sure that base schema exists in your project before applying them.

You also need the `member_avatars` (private) and `public_assets` storage buckets, and at least one user with the `admin` role in the `user_roles` table.

### 4. Deploy the Edge Functions

```bash
supabase functions deploy
```

For video meetings, add these secrets to your Supabase project:

```bash
supabase secrets set LIVEKIT_URL=wss://your-livekit-host \
  LIVEKIT_API_KEY=your-api-key \
  LIVEKIT_API_SECRET=your-api-secret
```

### 5. Run the app

```bash
npm run dev
```

Open the URL Vite prints (by default `http://localhost:5173`).

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |

## Deployment

The project is set up for [Vercel](https://vercel.com): the build command is `npm run build`, the output directory is `dist`, and all routes rewrite to `index.html` for client-side routing. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in your Vercel project's environment variables.

## Security Notes

- `service_role` keys are used only inside Edge Functions, never in the browser.
- Frontend signup cannot assign the admin role.
- Team capacity, one-team-per-member and leader validity are enforced in PostgreSQL.
- Row Level Security protects data, and admin access to private messages is audited.

## Contributing

Contributions are welcome.

1. Fork the repository
2. Create a branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m "Add your feature"`
4. Push the branch: `git push origin feature/your-feature`
5. Open a Pull Request

## License

Distributed under the [MIT License](LICENSE).

## Author

**Kasinath** - [@Kasinath2007](https://github.com/Kasinath2007)
