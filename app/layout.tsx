import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Wardrobe Advisor — Remember what you own",
  description:
    "Turn simple wardrobe photos into outfit ideas for today—and smarter decisions about what to buy next.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
