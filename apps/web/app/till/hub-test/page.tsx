import type { Metadata } from "next";
import { HubTest } from "./hub-test";

export const metadata: Metadata = { title: "Hub test" };

export default function HubTestPage() {
  return <HubTest />;
}
