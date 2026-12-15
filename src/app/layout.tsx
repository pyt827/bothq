import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BotHQ — Multi-Agent Control Plane",
  description:
    "Zero-Key-Custody · Agent-Agnostic Multi-Agent Control Plane for GitHub Issues & PRs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060a12] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        {children}
      </body>
    </html>
  );
}
