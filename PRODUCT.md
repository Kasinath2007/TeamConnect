# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Internal organization and company workspace users split into two strictly separated authenticated roles:

- **Administrators:** Authenticated via verified email credentials on the Admin login tab (`/login`). They manage the full directory of members, teams, projects, organizational roles, team leaders, member photos, website branding, login page appearance, and group chat moderation.
- **Members:** Self-registered via `/signup` with a `TC###` Member ID (`TC[0-9]{3}`) and automatically approved with the `member` authentication role. They sign in via the Member login tab (`/login`) to view their Member Dashboard, browse and join available teams, track assigned projects and organizational roles, manage permitted profile details and photos, and collaborate in real-time group chat.

## Product Purpose

TeamConnect is an internal organization workspace for structuring small, accountable teams, coordinating projects and organizational roles, and giving members and administrators a single live hub for daily collaboration. Success means admins can govern membership, team capacity, branding, and moderation reliably from one control plane while approved members can onboard immediately, join an available team, see their assignments, and communicate in real time without administrative bottlenecks.

## Positioning

Unlike generic team directories or unrestricted chat workspaces, TeamConnect enforces structured 5-member team governance directly in PostgreSQL (`max_members` constrained between 1 and 5, one team per member enforced via unique constraint, leader-must-be-member verification, and row-locked capacity RPCs) combined with controlled `TC###` member identity, admin-managed branding, and real-time All Members Group chat.

## Operating Context

- Used daily inside an organization across desktop, tablet, and mobile browsers.
- **Onboarding & Access:** New registrations pass a `TC###` Member ID (`TC[0-9]{3}`) in auth metadata (`handle_new_user()`), receive only the `member` role, and default to `approval_status = approved` so they can access the Member Dashboard after authentication and any required email confirmation, while admins retain activate/deactivate/suspend/delete controls.
- **Team Governance:** Teams have active/inactive status and a 1–5 member cap (`teams.max_members`). Members belong to at most one team (`team_members_one_team_per_user_key`). Team updates, assignments, and self-joins execute atomically through PostgreSQL RPCs (`admin_save_team`, `admin_assign_team_members`, `member_join_team`, `signup_assign_member_to_team`, `get_public_available_teams`).
- **Collaboration & Media:** Members and admins communicate in real time over Supabase Realtime (`group_messages`) with admin moderation. Avatars use image cropping (`ImageCropModal`) and private storage (`member_avatars` via signed URLs); website logos and login banners use `public_assets` synchronized via `app_settings` (`website_branding`, `login_appearance`).

## Capabilities and Constraints

- **Confirmed Capabilities:** Admin Control Panel (Members, Teams, Projects, Team Leaders, Organizational Roles, Member Photos, Website Branding, Login Page Appearance, Group Chat Moderation), Member Dashboard, Member/Team/Project/Role directory and detail pages, Group Chat, Member Signup, separated Admin/Member Login, and Password Reset.
- **Technical & Security Constraints:** Preserve existing Supabase database tables, relationships, and RLS policies; never delete or recreate existing tables; never expose `service_role` keys to the browser; never allow frontend signup to assign admin roles; execute privileged auth/account mutations server-side in Supabase Edge Functions (`member-signup`, `member-login`, `admin-manage-member`).
- **Validation Rules:** Member IDs must match `TC[0-9]{3}`; teams cannot exceed `max_members` (max 5) or assign the same user to multiple teams; member deletion must safely clean up related memberships and assignments without leaving orphaned records.
- **Undecided Facts:** Maximum total organization headcount, custom external SSO providers, and public-facing marketing/landing pages (none exist today) are not specified.

## Brand Commitments

- **Product Name:** TeamConnect.
- **Dynamic Branding Assets:** Administrators control the live organization logo (`app_settings.website_branding`)—including upload, replacement, removal, preview, and display sizing—and login page appearance (`app_settings.login_appearance`), reflected across the login page, sidebar, navigation bar, and header.

## Evidence on Hand

- **Frontend Application:** `src/App.tsx`, `src/pages/*`, `src/components/*`, `src/context/AuthContext.tsx`, `src/context/BrandingContext.tsx`, `src/services/teamconnect.ts`, `src/types/database.ts`.
- **Database Schema & Migrations:** `supabase/migrations/20261111000000_upgrade_teams_capacity_auto_approve_branding_and_tc_id.sql` and prior project migrations defining `teams`, `team_members`, `profiles`, `projects`, `group_messages`, `app_settings`, and RPC functions.
- **Server-Side Edge Functions:** `supabase/functions/member-signup/index.ts`, `supabase/functions/member-login/index.ts`, `supabase/functions/admin-manage-member/index.ts`.
- **Absences Not to Fabricate:** There are no marketing landing pages, customer testimonials, hardcoded sample directories, or placeholder statistics. Every displayed metric and record must originate from live Supabase queries.

## Product Principles

1. **Database-Enforced Governance:** Enforce team capacity limits, one-team-per-member rules, leader validity, and role separation in PostgreSQL constraints, RLS policies, and Edge Functions rather than trusting client state.
2. **Real Live State Only:** Every button, counter, table, chat stream, and branding asset reflects live Supabase state; never ship nonfunctional controls or sample records.
3. **Clear Role Separation:** Empower administrators with comprehensive CRUD and moderation controls while keeping member registration frictionless and strictly scoped to member permissions.
4. **Immediate Operational Clarity:** Surface clear capacity counts, validation messages, confirmation prompts for destructive actions, and live feedback after every mutation.

## Accessibility & Inclusion

- Target **WCAG 2.1 AA** readability and contrast across all interactive controls, glass/translucent surfaces, forms, and status indicators.
- Support full keyboard navigation and visible focus indicators across routing, tables, drawers/modals, and chat inputs.
- Respect `prefers-reduced-motion` and provide clear accessible labels, password visibility controls, and error notifications.
