import type { Metadata } from "next";

export const metadata: Metadata = {
  icons: {
    icon: "/House.png",
    apple: "/House.png",
  },
};

export default function HomeLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
