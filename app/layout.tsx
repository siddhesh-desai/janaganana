import type { Metadata } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@fontsource/noto-sans/latin-400.css";
import "@fontsource/noto-sans/latin-500.css";
import "@fontsource/noto-sans/latin-600.css";
import "@fontsource/noto-sans/latin-700.css";
import "@fontsource/noto-sans-devanagari/devanagari-400.css";
import "@fontsource/noto-sans-devanagari/devanagari-600.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Janaganana · Household Enumeration",
  applicationName: "Janaganana",
  icons: { icon: { url: "/janaganana.svg", type: "image/svg+xml" } },
  description:
    "Record and review household details in English or Hindi. Independent census survey prototype.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
