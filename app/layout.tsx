import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Closet Context — Your wardrobe, ready for today",
  description:
    "A context-aware wardrobe agent built for the fal x Sequoia hackathon.",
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
