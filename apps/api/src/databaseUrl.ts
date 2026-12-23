/**
 * The connection string for a serverless instance.
 *
 * Supabase's session pooler (port 5432) gives each client its own database
 * connection until it disconnects, and has 15 by default. Idle instances keep
 * theirs, so a few releases or a little traffic use them all up and every new
 * instance fails to connect. The transaction pooler (port 6543) lends one out
 * per transaction, which is what many short-lived instances need.
 *
 * Settings already in the URL are kept, and other databases are left alone.
 */
export function serverlessDatabaseUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (!url.hostname.endsWith(".pooler.supabase.com")) {
    return databaseUrl;
  }

  url.port = "6543";
  // The transaction pooler can't keep Prisma's prepared statements.
  url.searchParams.set("pgbouncer", "true");
  if (!url.searchParams.has("connection_limit")) {
    url.searchParams.set("connection_limit", "1");
  }
  return url.toString();
}
