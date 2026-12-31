import type { Metadata, Viewport } from "next";
import { Footer, Top } from "./_components/frame";
import { Ready } from "./_components/ready";
import { Story } from "./_components/story/story";
import { visitorsOnly } from "./_lib/visitor";
import "./story.css";

const description =
  "The till and stock system for Kenyan shops and supermarkets. It keeps selling when the internet drops, takes M-Pesa, cash and card, and counts every item.";

export const metadata: Metadata = {
  title: { absolute: "TECLER: the till for Kenyan shops" },
  description,
  openGraph: { title: "TECLER: the till for Kenyan shops", description, siteName: "TECLER", locale: "en_KE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#061f26" };

export default async function Home() {
  await visitorsOnly();
  return (
    <div className="site">
      <Top />
      <main>
        <Story />
        <Ready />
      </main>
      <div className="finale"><Footer /></div>
    </div>
  );
}
