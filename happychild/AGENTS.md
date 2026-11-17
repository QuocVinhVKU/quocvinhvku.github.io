# Happy Child project context

- Requests about pupils, teachers, weekly timetables, or recurring timetable templates refer to this `happychild/` application in the current repository.
- Start the local application with `happychild/start-local.bat`; its URL is `http://127.0.0.1:8080/happychild/`.
- Application data lives in Firebase Firestore, not in the static HTML. Distinguish local code changes from confirmed live data updates. Never report a Firebase update as complete without verifying it.
- For dated timetable requests, use the explicit dates anchored to the user's request date. Keep changes scoped to the requested pupils and weeks, preserve attendance/makeup accounting, and make any one-time migration idempotent across devices.
