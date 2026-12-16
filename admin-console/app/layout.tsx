import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MixMed Clinic — Staff Console",
  description: "MixMed Clinic Staff & Admin Console · Appointments, Clinical Records & Patient Registry",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="mixmed-admin-backdrop">{children}</body>
    </html>
  );
}
