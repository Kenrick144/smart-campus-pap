---
name: security-audit
description: Audit Smart Campus security across Next.js routes, Supabase Auth, PostgreSQL RLS, role permissions, APIs, PC Agent and deployment configuration. Use before security-sensitive changes and releases.
---
# Smart Campus security audit

Adapted from Cloudflare's security-audit-skill: https://github.com/cloudflare/security-audit-skill

## Scope
Review this multi-role school system handling student, teacher, staff and administrator data. Treat client input, imported Untis data, QR codes, temporary codes, browser state and external API responses as untrusted.

## Mandatory checks
1. Authentication: validate sessions server-side on every protected route and API. Never trust a client-supplied user ID or role.
2. Authorization: enforce least privilege in UI, server APIs/actions and Supabase RLS. Test all five profiles, ownership boundaries and cross-user access.
3. Database: inspect RLS policies, grants, security-definer functions, search_path, joins and views. Use parameterized queries. Never disable RLS to make tests pass.
4. Secrets: never read, print, copy, commit or expose .env files, tokens, service-role keys, credentials or private keys. Check diffs for accidental secrets.
5. Input/output: validate schemas at API boundaries; constrain IDs, pagination, uploads and imports; prevent SQL injection, XSS, path traversal and unsafe redirects.
6. QR and temporary codes: enforce expiry, one-time use where specified, rate limits, replay protection and server-side ownership checks. A QR value is not authorization by itself.
7. PC Agent: authenticate institutional Windows sessions, bind requests to the intended PC/user, validate the 10-minute code lifetime and prevent replay or privilege escalation.
8. Privacy: return only fields required by the caller; prevent cross-role leakage of student records, attendance justifications and logs.
9. Operations: inspect dependency alerts, CI permissions, deployment environment separation, logging, rate limiting and error messages.

## Workflow
- Map entry points, data flows, trust boundaries and roles before making claims.
- Test positive and negative cases for each role, including unauthenticated, wrong-role, cross-user and expired-code scenarios.
- Report findings with severity, affected path, reproducible evidence, impact and minimal remediation.
- Distinguish verified vulnerabilities from hypotheses. Never claim a clean audit if tests were blocked.
- Do not modify Supabase migrations, production data, secrets or deployment settings without explicit approval.
- Re-run focused tests after remediation and record exact commands and outcomes.
