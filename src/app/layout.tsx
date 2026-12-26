import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MoniqProvider } from "@/context/MoniqContext";

export const metadata: Metadata = {
  title: "Moniq — Smart Personal Finance & Cash Flow",
  description:
    "Track multi-currency accounts, expenses, budgets, and cash flow analytics with clarity.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground">
        <MoniqProvider>{children}</MoniqProvider>
      </body>
    </html>
  );
}
