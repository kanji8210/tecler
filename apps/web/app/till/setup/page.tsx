import type { Metadata } from "next";
import { DeviceSetup } from "./device-setup";

export const metadata: Metadata = { title: "Set up this till" };

export default function SetupPage() {
  return <DeviceSetup />;
}
