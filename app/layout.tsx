import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Liquified Guard",
  description: "Cross-venue event consistency checks with Solana devnet evidence"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            Liquified Guard
          </Link>
          <nav>
            <Link href="/api/verdicts">JSON API</Link>
            <Link href="/verify">Verify evidence</Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
