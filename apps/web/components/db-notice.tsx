import { Card } from "@/components/ui/card";

export function DatabaseNotice() {
  return (
    <Card className="mx-auto max-w-xl">
      <h2 className="font-display text-xl font-bold">Connect a PostgreSQL database</h2>
      <p className="mt-2 text-sm text-muted">
        Set <code>DATABASE_URL</code> and <code>BETTER_AUTH_SECRET</code> in <code>apps/web/.env.local</code>, then run{" "}
        <code>pnpm db:migrate</code>. The offline till at <a className="text-teal underline" href="/till">/till</a> works without one.
      </p>
    </Card>
  );
}
