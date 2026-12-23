import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/ThemeProvider";
import { themeSchema } from "@/lib/schemas";
import { THEME_COOKIE } from "@/lib/session-cookies";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Vireo Trading", template: "%s · Vireo Trading" },
  description: "Charting and trading analysis tools.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Read on the server so the first paint already has the right colours (no flash of the wrong theme).
  const stored = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = themeSchema.catch("teal").parse(stored);

  return (
    <html lang="en" data-theme={theme} className={geistSans.variable}>
      <body>
        <ThemeProvider initial={theme}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
