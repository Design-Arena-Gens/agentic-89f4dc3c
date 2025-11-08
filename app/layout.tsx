import './globals.css';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'HydroBalance Designer',
  description: 'Heating network sizing assistant for radiator systems'
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar">
      <body>{children}</body>
    </html>
  );
}
