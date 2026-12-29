# Wrapped archive and migrations

Archive queries use Drizzle over the existing `@libsql/client` connection.
`src/db/schema.ts` defines the Wrapped tables with their existing SQL names.
The routes archive activity before updating the display cache. Historical AI
updates preserve any provider/tool breakdown already stored for that day.

## Database setup

Create a dedicated production database in a separate Turso group. In the
portfolio’s Vercel project, set `TURSO_WRAPPED_DATABASE_URL` and the
`TURSO_WRAPPED_AUTH_TOKEN` Secret for Production only. Give Preview its own
database and token if it needs persistence.

When switching from `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, add the new
names before deploying the first commit that uses them. Keep the old names
while earlier commits still need to be rebuildable.

Create the production runtime token with these
[Turso permissions](https://docs.turso.tech/sdk/authorization/fine-grained-permissions)
on the production database. Apply the rule to each named table.

| Tables                                                                          | Permissions                      |
| ------------------------------------------------------------------------------- | -------------------------------- |
| `wrapped_workouts`, `wrapped_fitness_days`, `wrapped_ai_days`, `wrapped_events` | `data_read,data_add,data_update` |
| `wrapped_yearbook_signatures` | `data_read,data_add,data_update` |

The yearbook uses the `WRAPPED_YEARBOOK_MODERATION_TOKEN` deployment secret to
open submissions and authorize moderation. Only approved signatures appear in
the public gallery.

For local development, use a SQLite file without credentials:

```sh
mkdir -p .local
export TURSO_WRAPPED_DATABASE_URL=file:.local/wrapped.sqlite
pnpm db:migrate
pnpm dev
```

The development server accepts local database files only. Local builds and
previews without a database skip migrations. If a preview applies migrations
during its build, it requires a separate `TURSO_MIGRATION_AUTH_TOKEN` for its
test database.

## Preview migrations

Use a dedicated Turso database for Vercel Preview. In GitHub **Settings →
Environments**, create `preview-migrations`. Before adding credentials,
configure **Required reviewers** and disable administrator bypass. If you
are the sole reviewer, add only your account and leave **Prevent self-review**
off so you can approve runs you start. If another trusted reviewer is
available and you want independent approval, enable **Prevent self-review**.
Review the exact commit selected by each run, including its workflow and
migration scripts, before approving access to the platform token.

If your GitHub plan does not offer required reviewers, restrict the environment
to a protected branch that requires review before changes can land. Bring
migration changes into that branch before running the workflow. Only add the
platform token after an approval or protected-branch policy is in place.

Under the same environment, configure:

- Secrets `TURSO_WRAPPED_DATABASE_URL` and `TURSO_PLATFORM_API_TOKEN`. Scope the
  platform token to the dedicated Preview Turso group with only `db:mint-token`.
- Variables `TURSO_ORG_SLUG` and `TURSO_PREVIEW_DATABASE_NAME` for the Preview
  database. Use a Preview group separate from Production.

Each run mints a 30-minute SQL token for the Preview database with the permissions
specified in `migrate-production.mjs`.

Keep the Preview database URL and runtime token in Vercel. Set
`TURSO_MIGRATIONS_MANAGED_EXTERNALLY=1` for Preview and keep the Preview
platform token in GitHub. The workflow must first exist on the default branch
to accept manual dispatches. Bring those workflow changes into the branch
you plan to migrate before dispatching it.

When a branch changes the schema, open **Actions → Preview migrations → Run
workflow**, select that branch, and wait for success. The summary identifies
the migrated commit. Redeploy that commit in Vercel Preview afterward. Vercel
can still deploy automatically on push, so a Preview deployment may arrive
before its migration. Keep migrations compatible with other previews that use
the same database.

## Production releases

1. In GitHub **Settings → Environments**, create `production-migrations` and
   restrict deployments to `main`. Add a required reviewer if your GitHub plan
   supports it. Add the production `libsql://` URL as the environment secret
   `TURSO_WRAPPED_DATABASE_URL`. Add `TURSO_ORG_SLUG` as an environment variable
   and `TURSO_PLATFORM_API_TOKEN` as an environment secret. Create that Platform
   API token scoped to the Turso group containing
   `portfolio-wrapped`, with only `db:mint-token`. This scope
   can mint SQL credentials for any database in the group, so use a dedicated
   group for the Wrapped production database. For each release, the workflow
   mints a 30-minute SQL token with the permissions required by the archive and yearbook
   migrations. Review those grants in `migrate-production.mjs` when
   adding migrations. Set `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID` as variables
   in the same GitHub environment. The Vercel CLI OIDC policy must allow
   `deploy` for `portfolio` and match this repository’s release workflow on
   `main`. If multiple policies match, set `VERCEL_OIDC_POLICY_ID` to select one.
   Set `VERCEL_OIDC_AUDIENCE` only if you configured a custom audience. GitHub
   exchanges its workload identity for a short-lived Vercel credential after
   migrations succeed.
2. In Vercel, verify that the project is connected to this GitHub repo, the
   Production Branch is `main`, and production deployments automatically
   receive the production domains when ready. `vercel.json` disables automatic
   Git deployments from `main` so the release workflow controls their timing.
   In **Settings → Environment Variables**, verify the Production
   URL and runtime token point to the production database, and the Preview pair
   points to staging. Set `TURSO_MIGRATIONS_MANAGED_EXTERNALLY=1` for Production
   and keep the platform minting credential in GitHub. If staging is also
   migrated externally, set the flag separately for Preview after setting up
   that migration process.
3. Once the release is on `main`, open **Actions → Production release → Run
   workflow**, select `main`, and wait for success. The workflow deploys that
   run’s checkout to Vercel after migrations succeed and waits for the
   deployment. The run summary records the commit and deployment URL. If the
   workflow times out, check that deployment in Vercel before retrying. If
   `main` has advanced, start a new run for its current commit.
4. During the first cutover, verify archive reads and sync. If the old credential was downloaded to a device, rotate it
   once the cutover is stable.

On Vercel Hobby, environment scoping keeps the production token in the Vercel
deployment, but a valid token can still connect from elsewhere. For network
enforcement, Turso can allowlist the app and migration job’s outbound IPs.
Vercel’s [Static IPs](https://vercel.com/docs/networking/static-ips) add-on
requires Pro or Enterprise. If the migration job runs during a Vercel build,
enable static IP routing for builds on that project too.

The initial migration uses `IF NOT EXISTS` to support both a new database and
an existing database created from the legacy `schema.sql`. It assumes existing
tables match that legacy schema; it does not reconcile arbitrary schema drift.
The named events uniqueness index duplicates the legacy inline constraint on
existing databases but allows Drizzle to manage it consistently going forward.

## Schema changes

1. Edit `src/db/schema.ts`.
2. Run `pnpm db:generate` (offline, no database credentials required).
3. Review and commit the generated SQL and snapshots under `drizzle/`.
4. Apply with `pnpm db:migrate` before deploying the dependent application code.

`schema.sql` is retained as the legacy schema reference. Use Drizzle migrations
for new databases and future changes instead of editing that file.

Without a database connection, archive writes are skipped and reads fall back
to cache. An explicit remote migration requires `TURSO_MIGRATION_AUTH_TOKEN`.
