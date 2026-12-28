import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { companyName } from "@/lib/config";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: companyName || "AI PSA Suite",
  description: "AI-Powered Professional Services Automation — ERP, AI CRM & Voice Field Log",
  icons: {
    icon: [
      { url: "/brand/isotipo.svg", type: "image/svg+xml" },
    ],
    apple: "/brand/isotipo.svg",
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={inter.variable}>
      <body>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
