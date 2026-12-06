# lib/server/auth: admin passcode and sessions (C03)
- Only the scrypt hash of the passcode is stored (ADMIN_PASSCODE_HASH). Never log or persist the passcode.
- Comparisons must be constant-time; malformed hashes return false, never throw.
- Every planner handler and page calls requirePlanner(); proxy.ts is not the only check (INV-13).
- Session cookie: HttpOnly, Secure, SameSite=Lax, signed with SESSION_SECRET; sessionVersion cached ≤ 60 s.
- Any change: run `npm test` (passcode and session tests) and update PRD §6.1 if behaviour changes.
