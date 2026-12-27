import type { Metadata } from "next";
import { Geist, Geist_Mono, Noto_Sans_KR } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GV80",
  description: "Brandon Car - Smart 차계부",
  icons: {
    icon: "/icon.jpg",         // 일반 브라우저 아이콘
    apple: "/icon.jpg",        // iOS (아이폰/아이패드) 홈 화면 아이콘
  },
  // 안드로이드 및 기타 모바일 기기를 위한 설정
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "GV80",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${notoSansKr.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
