import type { Metadata } from "next";
import { Rubik, Space_Mono } from "next/font/google";
import "./globals.css";

const rubik = Rubik({
  subsets: ["latin"],
  variable: "--font-sans",
});

const spaceMono = Space_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Neon-Glass Weight Tracker",
  description:
    "Mobile-first PWA for tracking weight with a dark-mode glassmorphic theme.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${rubik.variable} ${spaceMono.variable} dark`}>
      <body className="bg-[#09090b] text-zinc-100 font-sans antialiased selection:bg-[#22c55e]/30 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] min-h-[100dvh] flex flex-col suppressHydrationWarning">
        {children}
      </body>
    </html>
  );
}
