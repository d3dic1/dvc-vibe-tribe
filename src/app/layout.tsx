import type { Metadata, Viewport } from "next";
import { Shantell_Sans, Funnel_Sans } from "next/font/google";
import "./globals.css";

const display = Shantell_Sans({ subsets: ["latin"], variable: "--font-display", weight: ["400", "500", "600", "700", "800"] });
const sans = Funnel_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Vibe Tribe",
  description: "An archipelago of floating rooms above the clouds. Walk over, meet the makers, open your own.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#A9B8EF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
