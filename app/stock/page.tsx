"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../utils/supabase";
import Link from "next/link";
import * as XLSX from "xlsx";
import StockLedger from "./StockLedger";

type FundAmount = number | string | null;
type FundColumn = "F01" | "F02" | "F03" | "F04" | "F05" | "F07" | "F08" | "F09" | "F10";
type FundItem = { column: FundColumn; label: string };
type FundDetail = Record<string, unknown> & { fd_cd: string };
type FundProfitSummary =
  | { status: "ready"; profit: number }
  | { status: "unavailable" | "incomplete" | "missing" };
type FundDetailForm = {
  fd_nm: string;
  fd_cnt: string;
  fd_in_amt: string;
  fd_mon_amt: string;
  fd_stk_no: string;
  fd_desc: string;
};
type FundFormData = {
  dividend_month: string;
  fund_column: FundColumn;
  amount_krw: string;
};
type StockSummaryItem = {
  stock_code: string;
  stock_name: string;
  quantity: number;
  averageBuyPrice: number | null;
};
type StockSummaryQuote = {
  price: number;
  previousClose: number | null;
};

const FUND_CODES: Record<"fuel" | "maint", FundColumn[]> = {
  fuel: ["F01", "F02", "F03", "F04", "F05"],
  maint: ["F07", "F08", "F09", "F10"]
};
const STOCK_SUMMARY_GRID_COLUMNS = "minmax(0, 3fr) minmax(0, 1.5fr) minmax(0, 2.5fr) minmax(0, 3fr)";

const FUND_LABEL_KEYS = ["FD_NM", "fd_nm", "fund_name", "fund_nm", "name", "title", "label"];

const isFundColumn = (value: string): value is FundColumn =>
  value === "F01" || value === "F02" || value === "F03" || value === "F04" || value === "F05" ||
  value === "F07" || value === "F08" || value === "F09" || value === "F10";

type FundRow = {
  F_MON: string | null;
  F01: FundAmount;
  F02: FundAmount;
  F03: FundAmount;
  F04: FundAmount;
  F05: FundAmount;
  F07: FundAmount;
  F08: FundAmount;
  F09: FundAmount;
  F10: FundAmount;
};

const formatFundAmount = (value: FundAmount) => {
  if (value === null || value === "") return "";
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString("ko-KR", { maximumFractionDigits: 2 })
    : String(value);
};

const getFundTicker = (code: string) =>
  code.length === 6 ? `${code.toUpperCase()}.KS` : code.toUpperCase();

const getFundRowTotal = (row: FundRow, items: FundItem[]) =>
  items.reduce<number>((sum, item) => sum + (Number(row[item.column]) || 0), 0);

const getFundColumnTotal = (rows: FundRow[], column: FundColumn) =>
  rows.reduce<number>((sum, row) => sum + (Number(row[column]) || 0), 0);

const getCurrentMonth = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const getFundLabel = (detail: FundDetail | undefined, column: FundColumn) => {
  if (!detail) return column;
  for (const key of FUND_LABEL_KEYS) {
    const value = detail[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") return String(value);
  }
  return column;
};

const buildFundItems = (tab: "fuel" | "maint", details: FundDetail[]): FundItem[] =>
  FUND_CODES[tab].map(column => {
    const detail = details.find(item => item.fd_cd === column);
    return { column, label: getFundLabel(detail, column) };
  });

const fundNumericFontStyle = {
  fontFamily: 'var(--font-noto-sans-kr), "Noto Sans KR", "Malgun Gothic", "Segoe UI", sans-serif',
  fontVariantNumeric: "tabular-nums",
} as const;

const getDetailValue = (detail: FundDetail | undefined, keys: string[]) => {
  if (!detail) return "";
  for (const key of keys) {
    const value = detail[key];
    if (value !== null && value !== undefined) return String(value);
  }
  return "";
};

export default function Home() {
  const [activeTab, setActiveTab] = useState<"stock" | "stockSummary" | "fuel" | "maint">("stockSummary");
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [fundRows, setFundRows] = useState<FundRow[]>([]);
  const [fundDetails, setFundDetails] = useState<FundDetail[]>([]);
  const [stockSummaryItems, setStockSummaryItems] = useState<StockSummaryItem[]>([]);
  const [isStockSummaryLoading, setIsStockSummaryLoading] = useState(false);
  const [stockSummaryPrices, setStockSummaryPrices] = useState<Record<string, StockSummaryQuote>>({});
  const [stockPurchasePrices, setStockPurchasePrices] = useState<Record<string, number>>({});
  const [isStockSummaryPricesLoading, setIsStockSummaryPricesLoading] = useState(false);
  const [stockPurchaseItem, setStockPurchaseItem] = useState<StockSummaryItem | null>(null);
  const [stockPurchasePriceInput, setStockPurchasePriceInput] = useState("");
  const [isStockPurchasePriceSaving, setIsStockPurchasePriceSaving] = useState(false);
  const [fundProfitSummaries, setFundProfitSummaries] = useState<Record<string, FundProfitSummary>>({});
  const [isFundProfitSummariesLoading, setIsFundProfitSummariesLoading] = useState(false);
  const [fundQuote, setFundQuote] = useState<{
    code: string;
    price: number;
    previousClose: number | null;
  } | null>(null);
  const [isFundQuoteLoading, setIsFundQuoteLoading] = useState(false);
  const [fundQuoteError, setFundQuoteError] = useState("");
  const fundQuoteRequestId = useRef(0);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const [isInputModalOpen, setIsInputModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailEditMode, setIsDetailEditMode] = useState(false);
  const [detailFdCd, setDetailFdCd] = useState<FundColumn | null>(null);
  const [detailForm, setDetailForm] = useState<FundDetailForm>({
    fd_nm: "",
    fd_cnt: "",
    fd_in_amt: "",
    fd_mon_amt: "",
    fd_stk_no: "",
    fd_desc: ""
  });
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; msg: string; type?: "info" | "error" }>({ isOpen: false, msg: "" });

  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [fundFormData, setFundFormData] = useState<FundFormData>({
    dividend_month: getCurrentMonth(),
    fund_column: "F01",
    amount_krw: ""
  });
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const fundTab = activeTab === "maint" ? "maint" : "fuel";

  const showToast = useCallback((msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const showAlert = (msg: string, type: "info" | "error" = "info") => {
    setAlertModal({ isOpen: true, msg, type });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) showAlert("로그인 실패: " + error.message, "error");
    else showToast("환영합니다!");
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  const fetchFundRows = useCallback(async () => {
    const { data, error } = await supabase
      .from("fund")
      .select("F_MON,F01,F02,F03,F04,F05,F07,F08,F09,F10")
      .order("F_MON", { ascending: false });
    if (error) {
      setFundRows([]);
      showToast(`FUND 조회 실패: ${error.message}`, "error");
      return false;
    }
    setFundRows(data ?? []);
    return true;
  }, [showToast]);

  const fetchFundDetails = useCallback(async () => {
    const { data, error } = await supabase
      .from("fund_dtl")
      .select("*");
    if (error) {
      setFundDetails([]);
      showToast(`펀드 상세 조회 실패: ${error.message}`, "error");
      return false;
    }
    setFundDetails((data ?? []).map(row => ({
      ...row,
      fd_cd: String(row.FD_CD ?? row.fd_cd ?? "")
    })) as FundDetail[]);
    return true;
  }, [showToast]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    supabase.auth.onAuthStateChange((_event, session) => setSession(session));
  }, []);

  useEffect(() => {
    if (!session || (activeTab !== "fuel" && activeTab !== "maint")) return;
    const loadRows = async () => {
      await fetchFundRows();
      await fetchFundDetails();
    };
    void loadRows();
  }, [session, activeTab, fetchFundRows, fetchFundDetails]);

  useEffect(() => {
    if (!session || (activeTab !== "fuel" && activeTab !== "maint") || fundDetails.length === 0) {
      setFundProfitSummaries({});
      setIsFundProfitSummariesLoading(false);
      return;
    }

    let isCurrent = true;
    setFundProfitSummaries({});
    setIsFundProfitSummariesLoading(true);

    const loadProfits = async () => {
      const summaries = await Promise.all(FUND_CODES[fundTab].map(async column => {
        const detail = fundDetails.find(item => item.fd_cd === column);
        if (!detail) return [column, { status: "missing" } as FundProfitSummary] as const;

        const code = getDetailValue(detail, ["FD_STK_NO", "fd_stk_no"]).trim();
        const quantityValue = getDetailValue(detail, ["FD_CNT", "fd_cnt", "fd_qty", "fund_qty", "fd_shr", "invest_qty", "quantity"]);
        const investmentValue = getDetailValue(detail, ["FD_IN_AMT", "fd_in_amt", "fd_amt", "fd_amount", "fund_amount", "amount", "investment_amount"]);
        const quantity = Number(quantityValue);
        const investmentAmount = Number(investmentValue);

        if (!code) {
          const hasInvestment = (Number.isFinite(quantity) && quantity > 0) ||
            (Number.isFinite(investmentAmount) && investmentAmount > 0);
          return [column, { status: hasInvestment ? "incomplete" : "missing" } as FundProfitSummary] as const;
        }
        if (!/^[a-zA-Z0-9]{1,6}$/.test(code) ||
            quantityValue.trim() === "" ||
            investmentValue.trim() === "" ||
            !Number.isFinite(quantity) ||
            !Number.isFinite(investmentAmount)) {
          return [column, { status: "incomplete" } as FundProfitSummary] as const;
        }

        try {
          const params = new URLSearchParams({ ticker: getFundTicker(code) });
          const response = await fetch(`/api/stock?${params}`);
          const data: { price?: number | string } = await response.json();
          const price = Number(data.price);
          const profit = price * quantity - investmentAmount;
          if (!response.ok || !Number.isFinite(price) || price <= 0 || !Number.isFinite(profit)) {
            return [column, { status: "unavailable" } as FundProfitSummary] as const;
          }
          return [column, { status: "ready", profit } as FundProfitSummary] as const;
        } catch {
          return [column, { status: "unavailable" } as FundProfitSummary] as const;
        }
      }));

      if (!isCurrent) return;
      setFundProfitSummaries(summaries.reduce<Record<string, FundProfitSummary>>((result, [column, summary]) => {
        result[column] = summary;
        return result;
      }, {}));
      setIsFundProfitSummariesLoading(false);
    };

    void loadProfits();
    return () => {
      isCurrent = false;
    };
  }, [session, activeTab, fundTab, fundDetails]);

  useEffect(() => {
    if (!session || activeTab !== "stockSummary") return;

    let isCurrent = true;
    const fetchStockSummary = async () => {
      setIsStockSummaryLoading(true);
      setStockSummaryPrices({});
      setStockPurchasePrices({});
      setIsStockSummaryPricesLoading(false);
      const [
        { data, error },
        { data: purchasePriceRows, error: purchasePriceError }
      ] = await Promise.all([
        supabase
          .from("stock_logs")
          .select("stock_code,stock_name,quantity,trade_type,unit_price"),
        supabase
          .from("fund_dtl")
          .select("FD_CD,FD_IN_AMT")
      ]);

      if (!isCurrent) return;
      if (error) {
        setStockSummaryItems([]);
        setIsStockSummaryLoading(false);
        showToast(`주식 종합 조회 실패: ${error.message}`, "error");
        return;
      }

      if (purchasePriceError) {
        showToast(`종목별 매입가 조회 실패: ${purchasePriceError.message}`, "error");
      } else {
        const purchasePrices: Record<string, number> = {};
        for (const row of purchasePriceRows ?? []) {
          const stockCode = String(row.FD_CD ?? "").trim();
          const rawPrice = row.FD_IN_AMT;
          if (!stockCode || rawPrice === null || rawPrice === undefined || rawPrice === "") continue;
          const price = Number(rawPrice);
          if (Number.isFinite(price)) purchasePrices[stockCode] = price;
        }
        setStockPurchasePrices(purchasePrices);
      }

      const totals = new Map<string, {
        stock_code: string;
        stock_name: string;
        quantity: number;
        buyUnitPriceTotal: number;
        buyCount: number;
      }>();
      for (const row of data ?? []) {
        const stockCode = String(row.stock_code ?? "").trim();
        const stockName = String(row.stock_name ?? "").trim();
        const quantity = Number(row.quantity);
        const unitPrice = row.unit_price === null || row.unit_price === undefined
          ? Number.NaN
          : Number(row.unit_price);
        const signedQuantity = row.trade_type === "BUY"
          ? quantity
          : row.trade_type === "SELL"
            ? -quantity
            : 0;
        const item = totals.get(stockCode);

        if (item) {
          item.quantity += Number.isFinite(signedQuantity) ? signedQuantity : 0;
          if (!item.stock_name && stockName) item.stock_name = stockName;
          if (row.trade_type === "BUY" && Number.isFinite(unitPrice)) {
            item.buyUnitPriceTotal += unitPrice;
            item.buyCount += 1;
          }
        } else {
          totals.set(stockCode, {
            stock_code: stockCode,
            stock_name: stockName,
            quantity: Number.isFinite(signedQuantity) ? signedQuantity : 0,
            buyUnitPriceTotal: row.trade_type === "BUY" && Number.isFinite(unitPrice) ? unitPrice : 0,
            buyCount: row.trade_type === "BUY" && Number.isFinite(unitPrice) ? 1 : 0
          });
        }
      }

      const items =
        Array.from(totals.values())
          .map(({ buyCount, buyUnitPriceTotal, ...item }) => ({
            ...item,
            averageBuyPrice: buyCount > 0 ? buyUnitPriceTotal / buyCount : null
          }))
          .filter(item => item.quantity !== 0)
          .sort((left, right) => right.quantity - left.quantity || left.stock_code.localeCompare(right.stock_code));
      setStockSummaryItems(items);
      setIsStockSummaryLoading(false);
      if (items.length === 0) return;

      setIsStockSummaryPricesLoading(true);
      const quotes = await Promise.all(items.map(async item => {
        if (!item.stock_code) return { stockCode: item.stock_code, price: null, previousClose: null, failed: true };

        try {
          const response = await fetch(`/api/stock?ticker=${encodeURIComponent(item.stock_code)}`);
          const quote: { price?: number | string; previousClose?: number | string | null } = await response.json();
          const price = Number(quote.price);
          const previousClose = quote.previousClose == null ? null : Number(quote.previousClose);
          if (!response.ok || !Number.isFinite(price)) {
            return { stockCode: item.stock_code, price: null, previousClose: null, failed: true };
          }
          return {
            stockCode: item.stock_code,
            price,
            previousClose: previousClose !== null && Number.isFinite(previousClose) ? previousClose : null,
            failed: false
          };
        } catch {
          return { stockCode: item.stock_code, price: null, previousClose: null, failed: true };
        }
      }));

      if (!isCurrent) return;
      const prices: Record<string, StockSummaryQuote> = {};
      for (const quote of quotes) {
        if (quote.price !== null) {
          prices[quote.stockCode] = { price: quote.price, previousClose: quote.previousClose };
        }
      }
      setStockSummaryPrices(prices);
      setIsStockSummaryPricesLoading(false);
      const failedQuoteCount = quotes.filter(quote => quote.failed).length;
      if (failedQuoteCount > 0) {
        showToast(`${failedQuoteCount}개 종목 시세 조회 실패`, "error");
      }
    };

    void fetchStockSummary();
    return () => {
      isCurrent = false;
    };
  }, [session, activeTab, showToast]);

  const openStockPurchasePriceModal = (item: StockSummaryItem) => {
    setStockPurchaseItem(item);
    setStockPurchasePriceInput(stockPurchasePrices[item.stock_code]?.toString() ?? "");
  };

  const closeStockPurchasePriceModal = () => {
    if (isStockPurchasePriceSaving) return;
    setStockPurchaseItem(null);
    setStockPurchasePriceInput("");
  };

  const saveStockPurchasePrice = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stockPurchaseItem || isStockPurchasePriceSaving) return;

    const stockCode = stockPurchaseItem.stock_code.trim();
    const rawPrice = stockPurchasePriceInput.trim();
    const price = Number(rawPrice);
    if (!stockCode) {
      showToast("종목코드가 없어 매입가를 저장할 수 없습니다.", "error");
      return;
    }
    if (!rawPrice || !Number.isFinite(price) || price <= 0) {
      showToast("0보다 큰 매입가를 입력해주세요.", "error");
      return;
    }

    setIsStockPurchasePriceSaving(true);
    try {
      const { data: existing, error: lookupError } = await supabase
        .from("fund_dtl")
        .select("FD_CD")
        .eq("FD_CD", stockCode)
        .limit(1)
        .maybeSingle();

      if (lookupError) {
        showToast(`매입가 확인 실패: ${lookupError.message}`, "error");
        return;
      }

      const { error } = existing
        ? await supabase.from("fund_dtl").update({ FD_IN_AMT: price }).eq("FD_CD", stockCode)
        : await supabase.from("fund_dtl").insert([{
            FD_CD: stockCode,
            FD_NM: stockPurchaseItem.stock_name || stockCode,
            FD_CNT: null,
            FD_IN_AMT: price,
            FD_MON_AMT: null,
            FD_STK_NO: stockCode,
            FD_DESC: ""
          }]);

      if (error) {
        showToast(`매입가 저장 실패: ${error.message}`, "error");
        return;
      }

      setStockPurchasePrices(current => ({ ...current, [stockCode]: price }));
      setStockPurchaseItem(null);
      setStockPurchasePriceInput("");
      showToast("매입가 저장 완료");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showToast(`매입가 저장 실패: ${message}`, "error");
    } finally {
      setIsStockPurchasePriceSaving(false);
    }
  };

  const downloadExcel = () => {
    if (fundRows.length === 0) return showAlert("데이터가 없습니다.", "error");
    const items = buildFundItems(fundTab, fundDetails);
    const headers = ["배당월", ...items.map(item => item.label)];
    const data = fundRows.map(row => [String(row.F_MON || "").replace(/-/g, '.'), ...items.map(item => row[item.column])]);
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...data]);
    const sheetName = fundTab === "fuel" ? "ISA내역" : "연금펀드내역";
    const fileName = fundTab === "fuel" ? "ISA내역" : "연금펀드내역";
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    XLSX.writeFile(workbook, `${fileName}_${new Date().toISOString().split('T')[0]}.xlsx`);
    showToast("📊 엑셀 다운로드 완료");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const month = fundFormData.dividend_month;
    const amount = Number(fundFormData.amount_krw);
    const items = buildFundItems(fundTab, fundDetails);
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      fundFormData.amount_krw.trim() === "" ||
      !Number.isFinite(amount) ||
      !items.some(item => item.column === fundFormData.fund_column)
    ) {
      showToast("배당월, 항목, 배당액을 확인해주세요.", "error");
      return;
    }

    const fundValue = { [fundFormData.fund_column]: amount };
    let updatedExistingRow = editingMonth !== null;

    if (editingMonth !== null) {
      if (month !== editingMonth) {
        const { data: targetRow, error: targetLookupError } = await supabase
          .from("fund")
          .select("F_MON")
          .eq("F_MON", month)
          .maybeSingle();
        if (targetLookupError) {
          showToast(`FUND 저장 실패: ${targetLookupError.message}`, "error");
          return;
        }
        if (targetRow) {
          showToast("선택한 배당월에 이미 데이터가 있어 월을 변경할 수 없습니다.", "error");
          return;
        }
      }

      const { data, error } = await supabase
        .from("fund")
        .update({ ...(month !== editingMonth ? { F_MON: month } : {}), ...fundValue })
        .eq("F_MON", editingMonth)
        .select("F_MON")
        .maybeSingle();
      if (error || !data) {
        showToast(`FUND 수정 실패: ${error?.message || "해당 배당월 행을 찾을 수 없습니다."}`, "error");
        return;
      }
    } else {
      const { data: existingRow, error: lookupError } = await supabase
        .from("fund")
        .select("F_MON")
        .eq("F_MON", month)
        .maybeSingle();
      if (lookupError) {
        showToast(`FUND 저장 실패: ${lookupError.message}`, "error");
        return;
      }

      updatedExistingRow = Boolean(existingRow);
      if (existingRow) {
        const { data, error } = await supabase
          .from("fund")
          .update(fundValue)
          .eq("F_MON", month)
          .select("F_MON")
          .maybeSingle();
        if (error || !data) {
          showToast(`FUND 저장 실패: ${error?.message || "해당 배당월 행을 찾을 수 없습니다."}`, "error");
          return;
        }
      } else {
        const { error } = await supabase
          .from("fund")
          .insert([{ F_MON: month, ...fundValue }]);
        if (error) {
          showToast(`FUND 저장 실패: ${error.message}`, "error");
          return;
        }
      }
    }

    const refreshed = await fetchFundRows();
    setEditingMonth(null);
    resetForm();
    setIsInputModalOpen(false);
    if (refreshed) showToast(updatedExistingRow ? "✅ 배당액 수정 완료" : "🚀 배당액 저장 완료");
  };

  const resetForm = (tab: "fuel" | "maint" = fundTab) => {
    const items = buildFundItems(tab, fundDetails);
    setEditingMonth(null);
    setFundFormData({
      dividend_month: getCurrentMonth(),
      fund_column: items[0]?.column ?? "F01",
      amount_krw: ""
    });
  };

  const openEditModal = (row: FundRow, column: FundColumn = buildFundItems(fundTab, fundDetails)[0]?.column ?? "F01") => {
    const month = String(row.F_MON || "").slice(0, 7);
    setEditingMonth(month);
    setFundFormData({
      dividend_month: month,
      fund_column: column,
      amount_krw: row[column] === null ? "" : String(row[column] ?? "")
    });
    setIsInputModalOpen(true);
  };

  const fetchFundQuote = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!/^[a-zA-Z0-9]{1,6}$/.test(code)) {
      setFundQuote(null);
      setFundQuoteError("펀드번호를 1~6자로 입력해주세요.");
      return;
    }

    const requestId = ++fundQuoteRequestId.current;
    const ticker = getFundTicker(code);
    setFundQuote(null);
    setFundQuoteError("");
    setIsFundQuoteLoading(true);

    try {
      const params = new URLSearchParams({ ticker });
      const response = await fetch(`/api/stock?${params}`);
      const data: { price?: number | string; previousClose?: number | string } = await response.json();
      const price = Number(data.price);
      if (!response.ok || !Number.isFinite(price) || price <= 0) {
        throw new Error("Fund quote unavailable");
      }
      const previousCloseValue = data.previousClose == null ? NaN : Number(data.previousClose);

      if (requestId === fundQuoteRequestId.current) {
        setFundQuote({
          code,
          price,
          previousClose: Number.isFinite(previousCloseValue) ? previousCloseValue : null
        });
      }
    } catch {
      if (requestId === fundQuoteRequestId.current) {
        setFundQuoteError("현재 시세를 조회하지 못했습니다.");
      }
    } finally {
      if (requestId === fundQuoteRequestId.current) {
        setIsFundQuoteLoading(false);
      }
    }
  };

  const openFundDetailModal = (column: FundColumn, editMode = false) => {
    const detail = fundDetails.find(item => item.fd_cd === column);
    const fundNumber = getDetailValue(detail, ["FD_STK_NO", "fd_stk_no"]);
    setDetailFdCd(column);
    setIsDetailEditMode(editMode);
    setDetailForm({
      fd_nm: getDetailValue(detail, ["FD_NM", "fd_nm", "fund_name", "fund_nm", "name", "title", "label"]),
      fd_cnt: getDetailValue(detail, ["FD_CNT", "fd_cnt", "fd_qty", "fund_qty", "fd_shr", "invest_qty", "quantity"]),
      fd_in_amt: getDetailValue(detail, ["FD_IN_AMT", "fd_in_amt", "fd_amt", "fd_amount", "fund_amount", "amount", "investment_amount"]),
      fd_mon_amt: getDetailValue(detail, ["FD_MON_AMT", "fd_mon_amt", "monthly_amount", "fund_monthly_amount"]),
      fd_stk_no: fundNumber,
      fd_desc: getDetailValue(detail, ["FD_DESC", "fd_desc", "fd_description", "fund_desc", "description", "memo"])
    });
    setFundQuote(null);
    setFundQuoteError("");
    if (fundNumber) void fetchFundQuote(fundNumber);
    setIsDetailModalOpen(true);
  };

  const closeFundDetailModal = () => {
    fundQuoteRequestId.current += 1;
    setIsDetailModalOpen(false);
    setIsDetailEditMode(false);
    setDetailFdCd(null);
    setFundQuote(null);
    setIsFundQuoteLoading(false);
    setFundQuoteError("");
    setDetailForm({ fd_nm: "", fd_cnt: "", fd_in_amt: "", fd_mon_amt: "", fd_stk_no: "", fd_desc: "" });
  };

  const saveFundDetail = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detailFdCd) return;

    if (detailForm.fd_nm.trim() === "") {
      showToast("펀드 명칭을 입력해주세요.", "error");
      return;
    }

    const existing = fundDetails.find(item => item.fd_cd === detailFdCd);
    const payload = {
      FD_CD: detailFdCd,
      FD_NM: detailForm.fd_nm.trim(),
      FD_CNT: detailForm.fd_cnt.trim() === "" ? null : Number(detailForm.fd_cnt),
      FD_IN_AMT: detailForm.fd_in_amt.trim() === "" ? null : Number(detailForm.fd_in_amt),
      FD_MON_AMT: detailForm.fd_mon_amt.trim() === "" ? null : Number(detailForm.fd_mon_amt),
      FD_STK_NO: detailForm.fd_stk_no.trim() === "" ? null : detailForm.fd_stk_no.trim(),
      FD_DESC: detailForm.fd_desc.trim()
    };

    if ((detailForm.fd_cnt.trim() !== "" && !Number.isFinite(payload.FD_CNT)) ||
        (detailForm.fd_in_amt.trim() !== "" && !Number.isFinite(payload.FD_IN_AMT)) ||
        (detailForm.fd_mon_amt.trim() !== "" && !Number.isFinite(payload.FD_MON_AMT))) {
      showToast("투자수와 금액은 숫자로 입력해주세요.", "error");
      return;
    }

    const { error } = existing
      ? await supabase.from("fund_dtl").update(payload).eq("FD_CD", detailFdCd)
      : await supabase.from("fund_dtl").insert([payload]);

    if (error) {
      if (error.code === "42501" || error.code === "PGRST301" || error.message?.toLowerCase().includes("not authorized")) {
        showToast("인증 또는 저장 권한이 없습니다. 로그인 상태와 Supabase RLS 정책을 확인해주세요.", "error");
      } else if (error.code === "PGRST204" && /'[^']+' column/.test(error.message)) {
        showToast("펀드 상세 테이블 컬럼이 실제 스키마와 일치하지 않습니다. FD_CD, FD_NM, FD_CNT, FD_IN_AMT, FD_MON_AMT, FD_STK_NO, FD_DESC를 확인해주세요.", "error");
      } else {
        showToast(`펀드 상세 저장 실패: ${error.message}`, "error");
      }
      return;
    }

    await fetchFundDetails();
    closeFundDetailModal();
    showToast("펀드 상세 정보 저장 완료");
  };

  if (!session) {
    return (
      <div className={`flex items-center justify-center h-screen font-sans p-6 ${isDarkMode ? 'bg-[#0a1122] text-slate-300' : 'bg-slate-100 text-slate-800'}`}>
        <div className={`w-full max-w-sm p-8 rounded-3xl shadow-2xl border ${isDarkMode ? 'bg-[#111c3a] border-[#1e2e56]' : 'bg-white border-slate-200'}`}>
          <h1 className={`text-2xl font-black mb-6 text-center tracking-tighter italic ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>Brandon CAR</h1>
          <form onSubmit={handleLogin} className="space-y-4">
            <input type="email" placeholder="Email" className={`w-full p-4 border rounded-2xl outline-none font-bold ${isDarkMode ? 'bg-[#1e2e56] border-[#2a3f75] text-white focus:border-blue-500 placeholder-[#5c72a8]' : 'bg-white border-slate-200 text-slate-800'}`} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input type="password" placeholder="Password" className={`w-full p-4 border rounded-2xl outline-none font-bold ${isDarkMode ? 'bg-[#1e2e56] border-[#2a3f75] text-white focus:border-blue-500 placeholder-[#5c72a8]' : 'bg-white border-slate-200 text-slate-800'}`} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="submit" className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-lg active:scale-95 transition-all shadow-xl">LOGIN</button>
          </form>
        </div>
      </div>
    );
  }

  const currentFundItems = buildFundItems(fundTab, fundDetails);
  const gridColumnWidth = fundTab === "fuel"
    ? "box-border min-w-0 flex-[0_0_14.2857%]"
    : "box-border min-w-0 flex-[0_0_16.6667%]";
  const fundGridTemplateColumns = fundTab === "fuel"
    ? "repeat(7, minmax(0, 1fr))"
    : "repeat(6, minmax(0, 1fr))";
  const currentFundTotals = currentFundItems.map(item => ({
    column: item.column,
    total: getFundColumnTotal(fundRows, item.column)
  }));
  const currentFundOverallTotal = fundRows.reduce(
    (total, row) => total + getFundRowTotal(row, currentFundItems),
    0
  );
  const fundProfitSummaryTotal = currentFundItems.reduce(
    (total, item) => {
      const summary = fundProfitSummaries[item.column];
      if (summary?.status === "ready") {
        total.value += summary.profit;
        total.count += 1;
      } else if (summary?.status === "unavailable" || summary?.status === "incomplete") {
        total.hasIssues = true;
      }
      return total;
    },
    { value: 0, count: 0, hasIssues: false }
  );
  const fundProfitSummaryTotalText = isFundProfitSummariesLoading
    ? "조회중"
    : fundProfitSummaryTotal.hasIssues
      ? "일부 미조회"
      : fundProfitSummaryTotal.count > 0
        ? formatFundAmount(fundProfitSummaryTotal.value)
        : "-";
  const fundProfitSummaryTotalColor = (() => {
    if (fundProfitSummaryTotal.hasIssues || fundProfitSummaryTotal.count === 0) return "";
    if (fundProfitSummaryTotal.value > 0) return isDarkMode ? "text-red-400" : "text-red-600";
    if (fundProfitSummaryTotal.value < 0) return isDarkMode ? "text-blue-400" : "text-blue-600";
    return "";
  })();
  const fundQuoteTextColor = (() => {
    if (!fundQuote || fundQuote.code !== detailForm.fd_stk_no || fundQuote.previousClose === null) return "";
    if (fundQuote.price > fundQuote.previousClose) return isDarkMode ? "text-red-400" : "text-red-600";
    if (fundQuote.price < fundQuote.previousClose) return isDarkMode ? "text-blue-400" : "text-blue-600";
    return "";
  })();
  const fundQuoteMatches = fundQuote?.code === detailForm.fd_stk_no;
  const fundEvaluationAmount = fundQuoteMatches && detailForm.fd_cnt.trim() !== ""
    ? fundQuote.price * Number(detailForm.fd_cnt)
    : null;
  const fundInvestmentAmount = Number(detailForm.fd_in_amt);
  const fundEvaluationProfit = fundEvaluationAmount !== null &&
    Number.isFinite(fundEvaluationAmount) &&
    detailForm.fd_in_amt.trim() !== "" &&
    Number.isFinite(fundInvestmentAmount)
    ? fundEvaluationAmount - fundInvestmentAmount
    : null;
  const fundEvaluationProfitColor = (() => {
    if (fundEvaluationProfit === null || fundEvaluationProfit === 0) return "";
    if (fundEvaluationProfit > 0) return isDarkMode ? "text-red-400" : "text-red-600";
    return isDarkMode ? "text-blue-400" : "text-blue-600";
  })();
  const fundRowsByYear = fundRows.reduce<Record<string, FundRow[]>>((groups, row) => {
    const year = String(row.F_MON || "").slice(0, 4);
    if (!year) return groups;
    if (!groups[year]) groups[year] = [];
    groups[year].push(row);
    return groups;
  }, {});

  return (
    <div style={{ height: "100dvh" }} className={`relative flex flex-col h-screen w-full mx-auto overflow-hidden font-sans transition-colors duration-300 ${isDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-slate-50 text-slate-800'}`}>

      {toast && <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[110] px-6 py-2 rounded-full shadow-xl bg-blue-600 text-white font-bold text-xs shrink-0">{toast.msg}</div>}

      {stockPurchaseItem && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={closeStockPurchasePriceModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-purchase-price-title"
            className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${isDarkMode ? "bg-[#111c3a] border-[#1e2e56]" : "bg-white border-slate-200"}`}
            onClick={event => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 id="stock-purchase-price-title" className="text-lg font-black">
                  {stockPurchaseItem.stock_name || "종목"} 매입가
                </h2>
                <p className="mt-1 text-xs font-bold opacity-60">종목코드: {stockPurchaseItem.stock_code}</p>
              </div>
              <button
                type="button"
                onClick={closeStockPurchasePriceModal}
                disabled={isStockPurchasePriceSaving}
                aria-label="닫기"
                className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <form onSubmit={saveStockPurchasePrice} className="space-y-5">
              <div>
                <label htmlFor="stock-purchase-price" className="mb-1 ml-1 block text-xs font-bold opacity-70">
                  매입가 (원)
                </label>
                <input
                  id="stock-purchase-price"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  autoFocus
                  value={stockPurchasePriceInput}
                  onChange={event => setStockPurchasePriceInput(event.target.value)}
                  placeholder="매입가 입력"
                  className={`w-full rounded-2xl border p-3 text-right text-base font-black outline-none ${isDarkMode ? "bg-[#1e293b] border-slate-700 text-white placeholder-slate-500" : "bg-white border-slate-300 text-slate-800 placeholder-slate-400"}`}
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeStockPurchasePriceModal}
                  disabled={isStockPurchasePriceSaving}
                  className={`flex-1 rounded-xl py-3 text-sm font-black disabled:opacity-50 ${isDarkMode ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-800"}`}
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isStockPurchasePriceSaving}
                  className="flex-1 rounded-xl bg-blue-600 py-3 text-sm font-black text-white disabled:opacity-50"
                >
                  {isStockPurchasePriceSaving ? "저장 중..." : "저장"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <header className={`w-full p-4 border-b shrink-0 ${isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2.5">
            <Link href="https://my-car-log.vercel.app/" className="flex items-center justify-center hover:opacity-70 transition-opacity">
              <img src="/GV80.jpg" alt="GV80" className="w-8 h-8 rounded-lg shadow-sm" />
            </Link>
            <Link href="/home" className="flex items-center justify-center hover:opacity-70 transition-opacity">
            <img src="/House.png" alt="홈지출내역" className="w-8 h-8 rounded-lg shadow-sm"/>
            </Link>

            <Link href="https://wonsabba-cash.vercel.app" className="flex items-center justify-center hover:opacity-70 transition-opacity">
            <img src="/Money.png" alt="현금내역" className="w-8 h-8 rounded-lg shadow-sm"/>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <button onClick={() => setIsDarkMode(!isDarkMode)} className={`text-[10px] font-bold px-2 py-1 rounded-md transition-all ${isDarkMode ? 'bg-[#334155] text-blue-300' : 'bg-slate-100 text-blue-600'}`}>
              {isDarkMode ? 'LIGHT' : 'DARK'}
            </button>
            <button onClick={handleLogout} className="text-[10px] font-bold text-slate-400">Logout</button>
          </div>
        </div>

        <div className={`flex p-1 rounded-2xl border ${isDarkMode ? 'bg-[#0f172a] border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
          <button onClick={() => {setActiveTab("stockSummary"); setIsInputModalOpen(false);}} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${activeTab === 'stockSummary' ? (isDarkMode ? 'bg-[#334155] text-white shadow-lg' : 'bg-white text-blue-600 shadow-md') : 'text-slate-500'}`}>주식</button>
          <button onClick={() => {setActiveTab("stock"); setIsInputModalOpen(false); resetForm("fuel");}} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${activeTab === 'stock' ? (isDarkMode ? 'bg-[#334155] text-white shadow-lg' : 'bg-white text-blue-600 shadow-md') : 'text-slate-500'}`}>거래내역</button>
          <button onClick={() => {setActiveTab("fuel"); resetForm("fuel");}} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${activeTab === 'fuel' ? (isDarkMode ? 'bg-[#334155] text-white shadow-lg' : 'bg-white text-blue-600 shadow-md') : 'text-slate-500'}`}>ISA</button>
          <button onClick={() => {setActiveTab("maint"); resetForm("maint");}} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${activeTab === 'maint' ? (isDarkMode ? 'bg-[#334155] text-white shadow-lg' : 'bg-white text-blue-600 shadow-md') : 'text-slate-500'}`}>연금펀드</button>
        </div>
      </header>

      {activeTab === "stock" ? (
        <StockLedger embedded darkMode={isDarkMode} onToggleDarkMode={() => setIsDarkMode(current => !current)} />
      ) : activeTab === "stockSummary" ? (
        <main className="flex-1 flex flex-col min-h-0 w-full overflow-hidden">
          <div className="flex-1 overflow-y-auto p-3">
            {isStockSummaryLoading ? (
              <div className="text-center py-20 opacity-50 font-bold">조회중...</div>
            ) : stockSummaryItems.length === 0 ? (
              <div className="text-center py-20 opacity-30 font-bold">데이터가 없습니다.</div>
            ) : (
              <div className="flex flex-col gap-2">
                <div style={{ gridTemplateColumns: STOCK_SUMMARY_GRID_COLUMNS }} className={`sticky top-0 z-10 grid items-center px-4 py-2 rounded-xl border text-[10px] font-bold ${isDarkMode ? 'bg-amber-500/10 border-amber-400/20 text-rose-200' : 'bg-amber-50 border-amber-200 text-rose-900'}`}>
                  <div className="min-w-0">종목</div>
                  <div className="flex justify-end text-right">보유수량</div>
                  <div className="text-right leading-tight">
                    <div>매입가</div>
                    <div className="mt-1">현재시세</div>
                  </div>
                  <div className="text-right leading-tight">
                    <div>매입금액</div>
                    <div>현재 평가금액</div>
                    <div className="mt-1">평가손익</div>
                  </div>
                </div>
                {stockSummaryItems.map(item => {
                  const currentQuote = stockSummaryPrices[item.stock_code];
                  const currentPrice = currentQuote?.price;
                  const previousClose = currentQuote?.previousClose;
                  const purchasePrice = stockPurchasePrices[item.stock_code] ?? item.averageBuyPrice;
                  const currentPriceColor = previousClose == null || currentPrice === undefined || currentPrice === previousClose
                    ? isDarkMode ? "text-orange-300" : "text-orange-700"
                    : currentPrice > previousClose
                      ? isDarkMode ? "text-red-400" : "text-red-600"
                      : isDarkMode ? "text-blue-400" : "text-blue-600";
                  const averagePurchaseAmount = purchasePrice === null
                    ? null
                    : purchasePrice * item.quantity;
                  const currentEvaluation = currentPrice === undefined ? null : item.quantity * currentPrice;
                  const evaluationProfit = currentEvaluation === null || averagePurchaseAmount === null
                    ? null
                    : currentEvaluation - averagePurchaseAmount;

                  return (
                    <div key={item.stock_code} style={{ gridTemplateColumns: STOCK_SUMMARY_GRID_COLUMNS }} className={`grid items-center p-4 rounded-2xl border ${isDarkMode ? 'bg-[#1e293b] border-amber-500/30' : 'bg-white border-amber-200 shadow-sm'}`}>
                      <div className="min-w-0">
                        <button
                          type="button"
                          disabled={!item.stock_code}
                          onClick={() => openStockPurchasePriceModal(item)}
                          title={item.stock_code ? "클릭하여 매입가 입력" : "종목코드가 없어 매입가를 입력할 수 없습니다"}
                          className={`block max-w-full truncate text-left font-black disabled:cursor-not-allowed ${isDarkMode ? "text-slate-100" : "text-black"} ${item.stock_code ? "cursor-pointer hover:underline" : ""}`}
                        >
                          {item.stock_name || "종목명 없음"}
                        </button>
                        <div className="mt-1 text-[11px] font-bold opacity-60">{item.stock_code || "종목코드 없음"}</div>
                      </div>
                      <div className="flex justify-end items-baseline text-right whitespace-nowrap">
                        <span className="text-sm font-black tabular-nums">{item.quantity.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}</span>
                        <span className="ml-1 text-[10px] font-bold opacity-70">주</span>
                      </div>
                      <div className="text-right tabular-nums whitespace-nowrap">
                        <div className={`mb-1 text-xs font-bold ${isDarkMode ? "text-slate-100" : "text-black"}`}>
                          {purchasePrice === null
                            ? "-"
                            : `${Math.floor(purchasePrice).toLocaleString("ko-KR")}원`}
                        </div>
                        <div className={`text-sm font-black ${currentPriceColor}`}>
                          {currentPrice === undefined
                            ? isStockSummaryPricesLoading ? "조회중..." : "-"
                            : `${Math.floor(currentPrice).toLocaleString("ko-KR")}원`}
                        </div>
                      </div>
                      <div className="text-right text-sm font-black tabular-nums whitespace-nowrap leading-tight">
                        <div>
                          {averagePurchaseAmount === null
                            ? "-"
                            : `${Math.floor(averagePurchaseAmount).toLocaleString("ko-KR")}원`}
                        </div>
                        <div className={`mt-1 ${isDarkMode ? 'text-orange-300' : 'text-orange-700'}`}>
                          {currentEvaluation === null
                            ? isStockSummaryPricesLoading ? "조회중..." : "-"
                            : `${Math.floor(currentEvaluation).toLocaleString("ko-KR")}원`}
                        </div>
                        <div className={`mt-1 ${evaluationProfit === null || evaluationProfit === 0 ? "" : evaluationProfit > 0 ? "text-red-500" : "text-blue-500"}`}>
                          {evaluationProfit === null
                            ? isStockSummaryPricesLoading && averagePurchaseAmount !== null ? "조회중..." : "-"
                            : `${evaluationProfit > 0 ? "+" : ""}${Math.floor(evaluationProfit).toLocaleString("ko-KR")}원`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      ) : (
      <main className="flex-1 flex flex-col min-h-0 w-full overflow-hidden">
        <div className={`px-5 py-4 border-b flex justify-between items-center shrink-0 ${isDarkMode ? 'bg-[#0f172a] border-slate-800' : 'bg-white border-slate-100'}`}>
          {/* ✅ 신규 버튼과 엑셀 버튼을 하나의 묶음으로 처리하여 나란히 배치 */}
          <div className="ml-auto flex items-center gap-2 shrink-0">

            <button
              onClick={downloadExcel}
              className={`p-1.5 rounded-md transition-all active:scale-90 ${isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`}
            >
              <span className="text-lg">📊</span>
            </button>

            <button
              type="button"
              onClick={() => {resetForm(); setIsInputModalOpen(true);}}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-black text-white shadow active:scale-95"
            >
              + 신규
            </button>

          </div>

        </div>

        <div style={{ gridTemplateColumns: fundGridTemplateColumns }} className={`px-4 py-1 grid items-stretch border-b text-[14px] font-black tracking-tight ${isDarkMode ? 'bg-[#1e293b]/50 border-slate-500 text-slate-300' : 'bg-slate-80 border-slate-300 text-slate-600'}`}>
          <div className={`${gridColumnWidth} min-h-[4.5rem] py-2 flex items-center justify-center text-center whitespace-nowrap border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-400'}`}>배당월</div>
          {currentFundItems.map(item => (
            <button
              type="button"
              key={item.column}
              onClick={(event) => {
                event.stopPropagation();
                openFundDetailModal(item.column, false);
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                openFundDetailModal(item.column, true);
              }}
              title={`${item.label} 상세정보 확인 (더블클릭하여 수정)`}
              className={`${gridColumnWidth} min-h-[4.5rem] py-2 px-1 flex items-center justify-end border-r text-right text-[14px] leading-tight whitespace-normal break-words [overflow-wrap:anywhere] font-black hover:text-blue-500 ${isDarkMode ? 'border-slate-600' : 'border-slate-400'}`}
            >
              {item.label}
            </button>
          ))}
          <div className={`${gridColumnWidth} min-h-[4.5rem] py-2 flex items-center justify-end text-right pr-2`}>
            월 합계
          </div>
        </div>

        <div
          style={{ gridTemplateColumns: fundGridTemplateColumns }}
          className={`grid items-center px-4 py-2 border-b font-black ${isDarkMode ? 'bg-slate-800/80 border-slate-700 text-slate-200' : 'bg-slate-100 border-slate-200 text-slate-700'}`}
        >
          <div className={`${gridColumnWidth} text-[14px] text-center border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-300'}`}>
            평가손익
          </div>
          {currentFundItems.map(item => {
            const summary = fundProfitSummaries[item.column];
            const profit = summary?.status === "ready" ? summary.profit : null;
            const text = isFundProfitSummariesLoading
              ? "조회중"
              : summary?.status === "ready"
                ? formatFundAmount(summary.profit)
                : summary?.status === "unavailable"
                  ? "조회 실패"
                  : summary?.status === "incomplete"
                    ? "정보 부족"
                    : "-";
            const color = profit === null || profit === 0
              ? ""
              : profit > 0
                ? isDarkMode ? "text-red-300" : "text-red-600"
                : isDarkMode ? "text-blue-300" : "text-blue-600";
            return (
              <div
                key={item.column}
                style={fundNumericFontStyle}
                className={`${gridColumnWidth} text-[14px] whitespace-nowrap text-right pr-2 border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-300'} ${color}`}
              >
                {text}
              </div>
            );
          })}
          <div
            style={fundNumericFontStyle}
            className={`${gridColumnWidth} text-[14px] whitespace-nowrap text-right pr-2 ${fundProfitSummaryTotalColor}`}
          >
            {fundProfitSummaryTotalText}
          </div>
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto pb-10 divide-y custom-scrollbar ${isDarkMode ? 'divide-slate-900' : 'divide-slate-100'}`}>
          {fundRows.map((row, index) => {
            const year = String(row.F_MON || "").slice(0, 4);
            const nextYear = String(fundRows[index + 1]?.F_MON || "").slice(0, 4);
            const isLastRowOfYear = Boolean(year) && (index === fundRows.length - 1 || nextYear !== year);
            const yearRows = fundRowsByYear[year] || [];

            return (
              <Fragment key={`${row.F_MON}-${index}`}>
                <div onDoubleClick={() => openEditModal(row)} title="더블클릭하여 배당액 수정" style={{ gridTemplateColumns: fundGridTemplateColumns }} className={`grid items-center px-4 py-4 cursor-pointer transition-all ${isDarkMode ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                  <div
                    style={fundNumericFontStyle}
                    className={`${gridColumnWidth} text-[14px] whitespace-nowrap font-black text-center tracking-normal border-r ${isDarkMode ? 'border-slate-600 text-blue-300' : 'border-slate-400 text-blue-700'}`}
                  >
                    {String(row.F_MON || "").replace(/-/g, '.')}
                  </div>
                  {currentFundItems.map(item => (
                    <div key={item.column} onDoubleClick={(event) => {
                      event.stopPropagation();
                      openEditModal(row, item.column);
                    }} title={`${item.label} 수정`} style={fundNumericFontStyle} className={`${gridColumnWidth} min-h-[1.25rem] text-[14px] whitespace-nowrap font-black text-right pr-2 tracking-normal border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-400'}`}>
                      {formatFundAmount(row[item.column])}
                    </div>
                  ))}
                  <div style={fundNumericFontStyle} className={`${gridColumnWidth} min-h-[1.25rem] text-[14px] whitespace-nowrap font-black text-right pr-2 tracking-normal ${isDarkMode ? 'text-red-300' : 'text-red-600'}`}>
                    {formatFundAmount(getFundRowTotal(row, currentFundItems))}
                  </div>
                </div>
                {isLastRowOfYear && (
                  <div style={{ gridTemplateColumns: fundGridTemplateColumns }} className={`grid items-center px-4 py-3 border-t font-black ${isDarkMode ? 'bg-slate-800/80 border-slate-700 text-slate-200' : 'bg-slate-100 border-slate-200 text-slate-700'}`}>
                    <div className={`${gridColumnWidth} text-[11px] text-center border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-300'}`}>
                      {year}년 합계
                    </div>
                    {currentFundItems.map(item => (
                      <div key={item.column} style={fundNumericFontStyle} className={`${gridColumnWidth} text-[13px] whitespace-nowrap text-right pr-2 tracking-normal border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-300'}`}>
                        {formatFundAmount(getFundColumnTotal(yearRows, item.column))}
                      </div>
                    ))}
                    <div style={fundNumericFontStyle} className={`${gridColumnWidth} text-[13px] whitespace-nowrap text-right pr-2 tracking-normal ${isDarkMode ? 'text-red-300' : 'text-red-600'}`}>
                      {formatFundAmount(yearRows.reduce((total, annualRow) => total + getFundRowTotal(annualRow, currentFundItems), 0))}
                    </div>
                  </div>
                )}
              </Fragment>
            );
          })}
          {fundRows.length === 0 && (
            <div className="text-center py-20 opacity-20 font-black">데이터가 없습니다.</div>
          )}
        </div>
        <div style={{ gridTemplateColumns: fundGridTemplateColumns }} className={`absolute bottom-0 left-0 right-0 z-30 grid items-center px-4 pt-2 pb-1 border-t-2 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] ${isDarkMode ? 'bg-[#1e293b] border-slate-500' : 'bg-slate-100 border-slate-300'}`}>
          <div className={`${gridColumnWidth} text-[14px] font-black text-center border-r ${isDarkMode ? 'border-slate-600' : 'border-slate-400'}`}>
            총합계
          </div>
          {currentFundTotals.map(({ column, total }) => (
            <div key={column} style={fundNumericFontStyle} className={`${gridColumnWidth} text-[14px] whitespace-nowrap font-black text-right pr-2 tracking-normal border-r ${isDarkMode ? 'border-slate-600 text-blue-300' : 'border-slate-400 text-blue-700'}`}>
              {formatFundAmount(total)}
            </div>
          ))}
          <div style={fundNumericFontStyle} className={`${gridColumnWidth} text-base whitespace-nowrap font-black text-right pr-2 tracking-normal text-black ${isDarkMode ? 'bg-slate-200' : ''}`}>
            {formatFundAmount(currentFundOverallTotal)}
          </div>
        </div>
      </main>
      )}

      {isDetailModalOpen && detailFdCd && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          onClick={closeFundDetailModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="fund-detail-title"
            className={`w-full max-w-4xl max-h-[85vh] overflow-y-auto p-5 rounded-[28px] shadow-2xl border ${isDarkMode ? 'bg-[#111c3a] border-[#1e2e56]' : 'bg-white border-slate-200'}`}
            onClick={event => event.stopPropagation()}
          >
            <div className="flex justify-end items-center mb-2">
              <h2 id="fund-detail-title" className={`mr-auto text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                {isDetailEditMode ? "펀드 상세정보 수정" : "펀드 상세정보"}
              </h2>
              <button type="button" onClick={closeFundDetailModal} aria-label="닫기" className="text-slate-500 text-lg">✕</button>
            </div>

            <form onSubmit={saveFundDetail} className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">펀드명칭</label>
                  <input
                    type="text"
                    value={detailForm.fd_nm}
                    disabled={!isDetailEditMode}
                    onFocus={event => event.target.select()}
                    onChange={event => setDetailForm(current => ({ ...current, fd_nm: event.target.value }))}
                    placeholder="펀드 명칭을 입력하세요"
                    className={`p-3 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">펀드번호</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={detailForm.fd_stk_no}
                    disabled={!isDetailEditMode}
                    onFocus={event => event.target.select()}
                    onChange={event => {
                      fundQuoteRequestId.current += 1;
                      setFundQuote(null);
                      setFundQuoteError("");
                      setIsFundQuoteLoading(false);
                      setDetailForm(current => ({
                        ...current,
                        fd_stk_no: event.target.value.slice(0, 6)
                      }));
                    }}
                    placeholder="펀드번호 (최대 6자)"
                    className={`p-3 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">투자수량</label>
                  <input
                    style={fundNumericFontStyle}
                    type={isDetailEditMode ? "number" : "text"}
                    step="any"
                    value={isDetailEditMode ? detailForm.fd_cnt : formatFundAmount(detailForm.fd_cnt)}
                    disabled={!isDetailEditMode}
                    onFocus={event => event.target.select()}
                    onChange={event => setDetailForm(current => ({ ...current, fd_cnt: event.target.value }))}
                    placeholder="0"
                    className={`p-3 border rounded-2xl w-full text-right text-base font-black outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">투자금액 (원)</label>
                  <input
                    style={fundNumericFontStyle}
                    type={isDetailEditMode ? "number" : "text"}
                    step="1"
                    value={isDetailEditMode ? detailForm.fd_in_amt : formatFundAmount(detailForm.fd_in_amt)}
                    disabled={!isDetailEditMode}
                    onFocus={event => event.target.select()}
                    onChange={event => setDetailForm(current => ({ ...current, fd_in_amt: event.target.value }))}
                    placeholder="0"
                    className={`p-3 border rounded-2xl w-full text-right text-base font-black outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">월간적립액 (원)</label>
                  <input
                    style={fundNumericFontStyle}
                    type={isDetailEditMode ? "number" : "text"}
                    step="1"
                    value={isDetailEditMode ? detailForm.fd_mon_amt : formatFundAmount(detailForm.fd_mon_amt)}
                    disabled={!isDetailEditMode}
                    onFocus={event => event.target.select()}
                    onChange={event => setDetailForm(current => ({ ...current, fd_mon_amt: event.target.value }))}
                    placeholder="0"
                    className={`p-3 border rounded-2xl w-full text-right text-base font-black outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => void fetchFundQuote(detailForm.fd_stk_no)}
                    disabled={isFundQuoteLoading || !detailForm.fd_stk_no}
                    className={`mb-1 ml-1 block w-full text-left text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${isDarkMode ? 'text-blue-300 hover:text-blue-200' : 'text-blue-800 hover:text-blue-900'}`}
                  >
                    현재 시세 (원)
                  </button>
                  <input
                    style={fundNumericFontStyle}
                    type="text"
                    readOnly
                    onClick={() => {
                      if (!isFundQuoteLoading && detailForm.fd_stk_no) {
                        void fetchFundQuote(detailForm.fd_stk_no);
                      }
                    }}
                    value={isFundQuoteLoading
                      ? "시세 조회 중..."
                      : fundQuoteMatches
                        ? fundQuote.price.toLocaleString("ko-KR")
                        : fundQuoteError}
                    placeholder={detailForm.fd_stk_no ? "시세 조회 전" : "펀드번호 입력 후 조회"}
                    className={`p-3 border rounded-2xl w-full cursor-pointer text-right text-base font-black outline-none ${fundQuoteTextColor} ${isDarkMode ? 'bg-[#1e293b] border-slate-700 placeholder-slate-500' : 'bg-white border-slate-300 placeholder-slate-400'}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">평가금액 (원)</label>
                  <input
                    style={fundNumericFontStyle}
                    type="text"
                    readOnly
                    value={isFundQuoteLoading
                      ? "시세 조회 중..."
                      : fundEvaluationAmount !== null && Number.isFinite(fundEvaluationAmount)
                        ? formatFundAmount(fundEvaluationAmount)
                        : ""}
                    placeholder={fundQuoteMatches ? "투자수 입력 후 계산" : "시세 조회 후 계산"}
                    className={`p-3 border rounded-2xl w-full text-right text-base font-black outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">평가손익 (원)</label>
                  <input
                    style={fundNumericFontStyle}
                    type="text"
                    readOnly
                    value={isFundQuoteLoading
                      ? "시세 조회 중..."
                      : fundEvaluationProfit !== null
                        ? formatFundAmount(fundEvaluationProfit)
                        : ""}
                    placeholder={!fundQuoteMatches
                      ? "시세 조회 후 계산"
                      : fundEvaluationAmount === null
                        ? "투자수 입력 후 계산"
                        : "투자금액 입력 후 계산"}
                    className={`p-3 border rounded-2xl w-full text-right text-base font-black outline-none ${fundEvaluationProfitColor || (isDarkMode ? "text-white" : "text-slate-800")} ${isDarkMode ? 'bg-[#1e293b] border-slate-700 placeholder-slate-500' : 'bg-white border-slate-300 placeholder-slate-400'}`}
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">설명</label>
                <textarea
                  rows={2}
                  value={detailForm.fd_desc}
                  disabled={!isDetailEditMode}
                  onFocus={event => event.target.select()}
                  onChange={event => setDetailForm(current => ({ ...current, fd_desc: event.target.value }))}
                  placeholder="펀드 설명을 입력하세요"
                  className={`h-16 resize-none px-3 py-2 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'}`}
                />
              </div>

              <div className="flex gap-3 pt-2">
                {isDetailEditMode ? (
                  <>
                    <button type="submit" className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-xl">
                      저장
                    </button>
                    <button type="button" onClick={closeFundDetailModal} className={`flex-1 py-4 rounded-2xl font-black ${isDarkMode ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-800'}`}>
                      닫기
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={event => {
                        event.preventDefault();
                        event.stopPropagation();
                        setIsDetailEditMode(true);
                      }}
                      className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-xl"
                    >
                      수정
                    </button>
                    <button type="button" onClick={closeFundDetailModal} className={`flex-1 py-4 rounded-2xl font-black ${isDarkMode ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-800'}`}>
                      닫기
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {isInputModalOpen && (activeTab === "fuel" || activeTab === "maint") && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className={`w-full max-w-md p-6 rounded-[32px] shadow-2xl border ${isDarkMode ? 'bg-[#111c3a] border-[#1e2e56]' : 'bg-white border-slate-200'}`}>
            <div className="flex justify-between items-center mb-6">
              <h2 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                {editingMonth !== null ? '배당액 수정' : (activeTab === 'fuel' ? 'ISA 배당 입력' : '연금펀드 배당 입력')}
              </h2>
              <button onClick={() => {setIsInputModalOpen(false); resetForm();}} className="text-slate-500 text-lg">✕</button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">배당월</label>
                <input type="month" className={`p-3 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white' : 'bg-white border-slate-300'}`} value={fundFormData.dividend_month} onChange={(e) => setFundFormData({ ...fundFormData, dividend_month: e.target.value })} onClick={(event) => {
                  if (typeof event.currentTarget.showPicker === "function") {
                    event.preventDefault();
                    event.currentTarget.showPicker();
                  }
                }} required />
              </div>
              <div>
                <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">항목</label>
                <select className={`p-3 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white' : 'bg-white border-slate-300'}`} value={fundFormData.fund_column} onChange={(e) => {
                  if (isFundColumn(e.target.value) && currentFundItems.some(item => item.column === e.target.value)) {
                    const row = editingMonth === null
                      ? undefined
                      : fundRows.find(fundRow => String(fundRow.F_MON || "").slice(0, 7) === editingMonth);
                    setFundFormData({
                      ...fundFormData,
                      fund_column: e.target.value,
                      amount_krw: editingMonth === null
                        ? fundFormData.amount_krw
                        : String(row?.[e.target.value] ?? "")
                    });
                  }
                }} required>
                  {currentFundItems.map(item => (
                    <option key={item.column} value={item.column}>{item.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold block opacity-60 ml-1 mb-1">배당액 (원)</label>
                <input type="number" step="1" className={`p-3 border rounded-2xl w-full font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white' : 'bg-white border-slate-300'}`} value={fundFormData.amount_krw} onChange={(e) => setFundFormData({ ...fundFormData, amount_krw: e.target.value })} required />
              </div>
              <div className="flex gap-3 pt-4">
                <button type="submit" className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-lg active:scale-95 transition-all shadow-xl">{editingMonth === null ? "저장" : "수정 저장"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 알림 및 확인 모달 (변화 없음) */}
      {alertModal.isOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className={`w-full max-w-xs rounded-3xl shadow-2xl flex flex-col ${isDarkMode ? 'bg-[#111c3a] border-[#1e2e56] border' : 'bg-white border-slate-200 border'}`}>
            <div className="p-6 text-center mt-2">
              <div className={`text-3xl mb-3 ${alertModal.type === 'error' ? 'text-red-500' : 'text-blue-500'}`}>{alertModal.type === 'error' ? '⚠️' : 'ℹ️'}</div>
              <p className={`text-sm font-bold leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{alertModal.msg}</p>
            </div>
            <div className="p-4 pt-0"><button onClick={() => setAlertModal({ isOpen: false, msg: "" })} className={`w-full py-3 rounded-xl font-black text-sm ${isDarkMode ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-800'}`}>확인</button></div>
          </div>
        </div>
      )}

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      `}</style>
    </div>
  );
}