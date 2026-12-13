"use client";

import { useState } from "react";
import Link from "next/link";
import { CashbookPage } from "../cash/page";
import HouseholdLedger from "./HouseholdLedger";

type HomeTab = "home" | "cash";

export default function HomeTabs() {
  const [activeTab, setActiveTab] = useState<HomeTab>("home");

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <nav
        aria-label="홈 화면 탭"
        className="flex-none border-b border-slate-200 bg-white px-4 pt-2"
      >
        <div className="mx-auto flex max-w-[1400px] items-center gap-2">
          <div role="tablist" className="flex gap-2">
            <button
              type="button"
              role="tab"
              onClick={() => setActiveTab("home")}
              aria-selected={activeTab === "home"}
              className={`border-b-2 px-5 py-3 text-sm font-black transition-colors ${
                activeTab === "home"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-400 hover:text-slate-700"
              }`}
            >
              House
            </button>
            <button
              type="button"
              role="tab"
              onClick={() => setActiveTab("cash")}
              aria-selected={activeTab === "cash"}
              className={`border-b-2 px-5 py-3 text-sm font-black transition-colors ${
                activeTab === "cash"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-400 hover:text-slate-700"
              }`}
            >
              Cash
            </button>
          </div>
          <Link
            href="/"
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-lg transition-opacity hover:opacity-70"
            title="메인으로 이동"
          >
            <img src="/GV80.jpg" alt="GV80 메인 바로가기" className="h-7 w-7 rounded-md" />
          </Link>
        </div>
      </nav>

      <main className="min-h-0 flex-1">
        {activeTab === "home" ? (
          <HouseholdLedger className="h-full" />
        ) : (
          <CashbookPage className="h-full" showMainShortcut={false} />
        )}
      </main>
    </div>
  );
}
