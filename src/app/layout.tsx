import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MoniqProvider } from "@/context/MoniqContext";
import { LanguageProvider } from "@/context/LanguageContext";
import { ThemeProvider } from "@/context/ThemeContext";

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

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('moniq_theme');
    var isDark = saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <ThemeProvider>
          <LanguageProvider>
            <MoniqProvider>{children}</MoniqProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
