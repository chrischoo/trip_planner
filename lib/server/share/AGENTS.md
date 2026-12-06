# lib/server/share: private share links (C12)
- Tokens: ≥ 128-bit random (crypto.randomBytes), URL-safe; stored by sha256(token) key; never logged (INV-9).
- One active link per trip. Publishing is only ever a manual planner action (INV-7).
- Revoke/regenerate must take effect immediately: delete shares/{hash}; reads bypass the Blob cache.
- Any change: run the share-service tests and update PRD §14.2 if behaviour changes.
