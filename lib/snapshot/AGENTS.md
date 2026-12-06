# lib/snapshot: viewer snapshot builder (C13)
- Pure module: no I/O, no imports from app/, components/, lib/storage, lib/providers.
- Output must satisfy ViewerSnapshotSchema (allow-list) and INV-2:
  no hotel names, addresses or exact hotel coordinates; bases shown approximately (~1 km);
  polylines trimmed about 1 km from both ends, including transfer days (PRD §14.3).
- Any change: run the snapshot no-leak tests and update PRD §14.3 if behaviour changes.
