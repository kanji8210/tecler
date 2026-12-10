import Fastify from "fastify";
import { z } from "zod";
import { computeSaleTotals } from "@tecler/core";

const app = Fastify({ logger: true });

app.get("/health", async () => ({ ok: true, service: "tecler-api" }));

const saleLine = z.object({
  itemCode: z.string(),
  classCode: z.string(),
  name: z.string(),
  barcode: z.string().optional(),
  unitPrice: z.number().nonnegative(),
  quantity: z.number().positive(),
  discount: z.number().nonnegative().optional(),
  taxType: z.enum(["A", "B", "C", "D", "E"]),
});

const pushBody = z.object({
  deviceId: z.string(),
  sales: z.array(z.object({ id: z.string().uuid(), createdAt: z.string(), lines: z.array(saleLine) })),
});

/**
 * Sync endpoint: tills push sales queued while offline.
 * Idempotent by sale id. Next steps: persist to Postgres, enqueue eTIMS signing job.
 */
app.post("/sync/push", async (req, reply) => {
  const body = pushBody.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
  const accepted = body.data.sales.map((s) => ({ id: s.id, total: computeSaleTotals(s.lines).total }));
  return { accepted };
});

const port = Number(process.env.PORT ?? 4000);
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
