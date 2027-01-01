import type { Metadata } from "next";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/700.css";
import "./globals.css";
import { ErpShell } from "@/components/ErpShell";

export const metadata: Metadata = {
  title: "ADAREDI.COM - Orders & Profit Hub",
  description:
    "Order management, dynamic profit analytics, pricing rules, and Royal Express (Curfox) courier integration for ADAREDI.COM.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body>
        <ErpShell>{children}</ErpShell>
      </body>
    </html>
  );
}
