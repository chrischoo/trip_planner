# lib/snapshot: viewer snapshot builder (C13)
- Pure module: no I/O, no imports from app/, components/, lib/storage, lib/providers.
- Output must satisfy ViewerSnapshotSchema (strict allow-list, INV-2): never planner-only data
  (unscheduled places, questions, placeInfo, history, raw replies, preferences).
- Since D20, start/end points (hotels, airports) ARE shown by name and exact location, and route lines
  run start point → stops → end point (PRD §14.3).
- Any change: run the snapshot tests and update PRD §14.3 if behaviour changes.
