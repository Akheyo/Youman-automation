import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Auftragswächter', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
