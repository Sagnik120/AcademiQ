# web

The AcademiQ front end: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query. It has 26 pages across three portals:

- **Learner** (`/learn`): courses and lessons, live classes, Face-ID check-in, the proctored exam screen (`/exam/[attemptId]`) with webcam capture and live trust score, results with AI feedback.
- **Educator** (`/teach`): course builder, question bank, AI question generator, exam builder, live classes (`/live/[roomId]`, WebRTC), attempt review with alert snapshots and grade overrides.
- **Admin** (`/admin`): users, platform stats, audit log.

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

Set `NEXT_PUBLIC_API_URL` in `.env.local` if the backend is not at `http://localhost:8000`. Proctoring capture lives in [src/components/exam/use-proctor.ts](src/components/exam/use-proctor.ts) (one 640×480 JPEG every 2.5 s) and [src/components/camera.tsx](src/components/camera.tsx).
