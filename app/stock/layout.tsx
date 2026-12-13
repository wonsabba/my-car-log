import type { Metadata } from "next";

export const metadata: Metadata = {
  icons: {
    icon: "/Stock.png",
    apple: "/Stock.png",
  },
};

export default function StockLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
