import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MixMed Clinic — Patient Portal",
  description: "MixMed Clinic Patient Portal · Appointments, Medical Records & Clinic Bulletin",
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
      <body className="mixmed-backdrop">{children}</body>
    </html>
  );
}
