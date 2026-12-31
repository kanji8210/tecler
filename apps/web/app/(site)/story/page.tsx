import type { Metadata, Viewport } from "next";
import { Top } from "../_components/frame";
import { Story } from "../_components/story/story";
import { visitorsOnly } from "../_lib/visitor";
import "../story.css";

/** The new home page while it is being made. Not linked from anywhere and kept out of search. */
export const metadata: Metadata = { title: { absolute: "TECLER home page draft" }, robots: { index: false } };
export const viewport: Viewport = { themeColor: "#061f26" };

export default async function Draft() {
  await visitorsOnly();
  return <div className="site"><Top /><main><Story /></main></div>;
}
