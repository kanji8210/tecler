import "server-only";
import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/session";

/** The website is for visitors. Anyone signed in goes to TECLER, which sends each person to their own first page. */
export async function visitorsOnly() {
  if (await isSignedIn()) redirect("/app");
}
