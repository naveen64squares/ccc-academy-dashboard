# Coimbatore Chess Centre Academy Dashboard — Repository Rules

## Mandatory Build, Commit & Push Workflow

After every requested code, schema, or design change in this repository:

1. Verify `npm run build` passes with zero errors (`tsc -b && vite build`).
2. Stage all changes:
   ```bash
   git add .
   ```
3. Commit with a clear descriptive message:
   ```bash
   git commit -m "<clear descriptive message>"
   ```
4. Push to the main branch:
   ```bash
   git push origin main
   ```

## Architecture Guardrails

- **Role-Based Access Control (RBAC)**: Every new query, route, or action must respect the three roles: `master_admin`, `coach`, and `student`.
- **Database First**: Keep `supabase/schema.sql` and `src/types/database.ts` strictly in sync whenever tables, columns, or RLS policies change.
- **Demo Mode Compatibility**: Every module must work seamlessly both against live Supabase (configured via `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) and in local Demo Mode.
- **Brand Identity**: Coimbatore Chess Centre (`coimbatorechesscentre.com`) — deep slate/navy surfaces, warm amber/gold accents, clean white cards, crisp typography.
