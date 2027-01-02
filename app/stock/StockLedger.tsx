"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../utils/supabase";
import Link from "next/link";

const getStockKey = (stockName: string | null | undefined, stockCode: string | null | undefined) =>
  JSON.stringify([stockName ?? "", stockCode ?? ""]);

type StockLedgerProps = {
  embedded?: boolean;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
};

export default function StockLedger({ embedded = false, darkMode, onToggleDarkMode }: StockLedgerProps) {
  const [localDarkMode, setLocalDarkMode] = useState(false);
  const isDarkMode = darkMode ?? localDarkMode;
  const toggleDarkMode = () => {
    if (onToggleDarkMode) onToggleDarkMode();
    else setLocalDarkMode(current => !current);
  };
  const [logs, setLogs] = useState<any[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isFormReadOnly, setIsFormReadOnly] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);
  const [session, setSession] = useState<any>(null);
  const [selectedStockKey, setSelectedStockKey] = useState("");

  // ✅ 삭제 관련 상태 (이 부분이 있어야 에러가 안 납니다)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  
  const [currentPrices, setCurrentPrices] = useState<Record<string, number>>({});

  const [formData, setFormData] = useState({
    trade_date: new Date().toISOString().split('T')[0],
    stock_name: "",
    stock_code: "",
    trade_type: "BUY",
    quantity: "",
    unit_price: "",
    fee: "",
    tax: "",
    total_amount: "",
    profit: "",
    memo: ""
  });

  const phColor = isDarkMode ? "placeholder-slate-400" : "placeholder-slate-500";
  const formatNumberForDisplay = (value: string) => {
    if (value.trim() === "") return "";
    const number = Number(value);
    return Number.isFinite(number)
      ? number.toLocaleString("ko-KR", { maximumFractionDigits: 2 })
      : value;
  };
  
  // ✅ 모든 입력창 스타일 통일 변수
  const inputBaseStyle = `p-2 rounded-lg text-[13px] font-bold outline-none border transition-all ${
    isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-800'
  }`;

  // ✅ 삭제 모달 열기 함수 (에러 해결 핵심)
  const openDeleteModal = (id: number) => {
    setDeleteTargetId(id);
    setIsDeleteModalOpen(true);
  };

  // ✅ 삭제 확정 함수
  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    const { error } = await supabase.from("stock_logs").delete().eq("id", deleteTargetId);
    if (!error) {
      showToast("삭제 완료");
      fetchLogs();
      if (editingId === deleteTargetId) resetForm();
    }
    setIsDeleteModalOpen(false);
    setDeleteTargetId(null);
  };

  const openExternalFinance = (e: React.MouseEvent, name: string, code?: string) => {
    e.stopPropagation();
    const url = code 
      ? `https://finance.naver.com/item/main.naver?code=${code}`
      : `https://search.naver.com/search.naver?query=${encodeURIComponent(name + " 주식 시세")}`;
    window.open(url, "_blank");
  };

  const fetchRealTimePrice = async (e: React.MouseEvent, log: any) => {
    e.stopPropagation();
    const code = log.stock_code;
    const name = log.stock_name;
    if (!code) { showToast("종목코드를 입력해주세요.", "error"); return; }
    showToast(`${name} 시세 조회 중...`);
    try {
      const res = await fetch(`/api/stock?ticker=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (data.price) {
        const currentPrice = Number(data.price);
        setCurrentPrices(prev => ({ ...prev, [code]: currentPrice }));

        const boughtQty = Number(log.quantity) || 0;
        const boughtUnit = Number(log.unit_price) || 0;
        const investedTotal = Number(log.total_amount) || (boughtQty * boughtUnit);
        const currentTotal = boughtQty * currentPrice;

        const priceGainPercent = boughtUnit > 0 ? ((currentPrice - boughtUnit) / boughtUnit) * 100 : 0;
        const investedGain = currentTotal - investedTotal;
        const investedGainPercent = investedTotal > 0 ? (investedGain / investedTotal) * 100 : 0;

        const gainSymbol = investedGain >= 0 ? '+' : '-';
        showToast(`${name} : ${currentPrice.toLocaleString()}원\n시세 : ${priceGainPercent.toFixed(2)}%\n손익 : ${gainSymbol}${Math.abs(investedGain).toLocaleString()}원`, investedGain >= 0 ? 'success' : 'error');
      } else throw new Error();
    } catch (e) {
      showToast("시세 조회 실패", "error");
    }
  };

  useEffect(() => {
    const qty = Number(formData.quantity) || 0;
    const price = Number(formData.unit_price) || 0;
    const fee = Number(formData.fee) || 0;
    const tax = Number(formData.tax) || 0;
    if (qty > 0 && price > 0) {
      const calculated = formData.trade_type === "BUY" ? (qty * price) + fee + tax : (qty * price) - fee - tax;
      setFormData(prev => ({ ...prev, total_amount: calculated.toString() }));
    }
  }, [formData.quantity, formData.unit_price, formData.fee, formData.tax, formData.trade_type]);

  const startEdit = (log: any) => {
    setIsFormReadOnly(false);
    setEditingId(log.id);
    setIsFormModalOpen(true);
    setFormData({
      trade_date: log.trade_date,
      stock_name: log.stock_name,
      stock_code: log.stock_code || "",
      trade_type: log.trade_type,
      quantity: log.quantity.toString(),
      unit_price: log.unit_price.toString(),
      fee: log.fee?.toString() || "0",
      tax: log.tax?.toString() || "0",
      total_amount: log.total_amount.toString(),
      profit: log.profit?.toString() || "0",
      memo: log.memo || ""
    });
  };

  const openView = (log: any) => {
    setIsFormReadOnly(true);
    setEditingId(log.id);
    setIsFormModalOpen(true);
    setFormData({
      trade_date: log.trade_date,
      stock_name: log.stock_name,
      stock_code: log.stock_code || "",
      trade_type: log.trade_type,
      quantity: log.quantity.toString(),
      unit_price: log.unit_price.toString(),
      fee: log.fee?.toString() || "0",
      tax: log.tax?.toString() || "0",
      total_amount: log.total_amount.toString(),
      profit: log.profit?.toString() || "0",
      memo: log.memo || ""
    });
  };

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    supabase.auth.onAuthStateChange((_event, session) => setSession(session));
  }, []);

  useEffect(() => { if (session) fetchLogs(); }, [session]);

  const fetchLogs = async () => {
    const { data, error } = await supabase.from("stock_logs").select("*").order("trade_date", { ascending: false });
    if (!error) setLogs(data || []);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormReadOnly) return;
    const payload = { ...formData, quantity: Number(formData.quantity), unit_price: Number(formData.unit_price), fee: Number(formData.fee), tax: Number(formData.tax), total_amount: Number(formData.total_amount), profit: Number(formData.profit) };
    const { error } = editingId ? await supabase.from("stock_logs").update(payload).eq("id", editingId) : await supabase.from("stock_logs").insert([payload]);
    if (!error) { showToast("저장 완료"); resetForm(); fetchLogs(); }
  };

  const resetForm = () => {
    setEditingId(null);
    setIsFormModalOpen(false);
    setIsFormReadOnly(false);
    setFormData({ trade_date: new Date().toISOString().split('T')[0], stock_name: "", stock_code: "", trade_type: "BUY", quantity: "", unit_price: "", fee: "", tax: "", total_amount: "", profit: "", memo: "" });
  };

  const totalProfit = logs.reduce((sum, log) => sum + (Number(log.profit) || 0), 0);
  const seenStockKeys = new Set<string>();
  const stockOptions = logs.reduce<{ key: string; stockName: string; stockCode: string }[]>((options, log) => {
    const stockName = log.stock_name ?? "";
    const stockCode = log.stock_code ?? "";
    const key = getStockKey(stockName, stockCode);
    if (!seenStockKeys.has(key)) {
      seenStockKeys.add(key);
      options.push({ key, stockName, stockCode });
    }
    return options;
  }, []);
  const activeStockKey = stockOptions.some(option => option.key === selectedStockKey) ? selectedStockKey : "";
  const filteredLogs = activeStockKey
    ? logs.filter(log => getStockKey(log.stock_name, log.stock_code) === activeStockKey)
    : logs;

  if (!session) return <div className={`p-10 text-white font-black bg-[#0f172a] ${embedded ? "h-full" : "h-screen"} text-center`}>LOGIN REQUIRED...</div>;

  return (
    <div className={`flex flex-col ${embedded ? "flex-1 min-h-0" : "h-screen"} w-full mx-auto overflow-hidden font-sans transition-colors ${isDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-slate-50 text-slate-800'}`}>
      {toast && <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[110] px-6 py-2 rounded-full bg-blue-600 text-white font-bold text-xs shrink-0 whitespace-pre-line">{toast.msg}</div>}

      {/* ✅ 커스텀 삭제 모달 UI */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className={`w-full max-w-xs rounded-3xl shadow-2xl overflow-hidden flex flex-col ${isDarkMode ? 'bg-[#111c3a] border-[#1e2e56] border' : 'bg-white border-slate-200 border'}`}>
            <div className={`p-5 border-b text-center ${isDarkMode ? 'border-slate-700' : 'border-slate-100'}`}><h2 className="text-lg font-black tracking-tight">알림</h2></div>
            <div className="p-6 text-center"><p className="text-sm font-bold">정말로 삭제하시겠습니까?</p></div>
            <div className="flex p-4 gap-3 pt-0">
              <button onClick={() => setIsDeleteModalOpen(false)} className={`flex-1 py-3 rounded-xl font-bold text-sm ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>취소</button>
              <button onClick={confirmDelete} className="flex-1 py-3 rounded-xl font-bold text-sm bg-red-600 text-white">삭제</button>
            </div>
          </div>
        </div>
      )}

      {isFormModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm"
          onClick={resetForm}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-form-title"
            className={`my-auto w-full max-w-lg rounded-2xl border p-4 shadow-2xl ${isDarkMode ? 'bg-[#1e293b] border-slate-700' : 'bg-white border-slate-200'}`}
            onClick={e => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="stock-form-title" className="text-lg font-black">
                {isFormReadOnly ? "거래 상세" : editingId ? "거래 수정" : "신규 거래"}
              </h2>
              <button type="button" onClick={resetForm} aria-label="닫기" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">✕</button>
            </div>
            <form onSubmit={handleSave} className={`space-y-2 p-3 rounded-2xl border transition-all ${editingId ? 'bg-orange-950/10 border-orange-800' : (isDarkMode ? 'bg-[#0f172a]/50 border-slate-700' : 'bg-slate-00 border-slate-200')}`}>
              <div className="grid grid-cols-2 gap-1">
                <input type="date" disabled={isFormReadOnly} className={`${inputBaseStyle} disabled:opacity-70`} value={formData.trade_date} onChange={e => setFormData({...formData, trade_date: e.target.value})} required />
                <div className={`flex p-0.5 rounded-lg border ${isDarkMode ? 'bg-[#1e293b] border-slate-700' : 'bg-white border-slate-300'}`}>
                  <button type="button" disabled={isFormReadOnly} onClick={() => setFormData({...formData, trade_type: 'BUY'})} className={`flex-1 py-1 rounded-md text-[11px] font-black ${formData.trade_type === 'BUY' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-400'}`}>매수</button>
                  <button type="button" disabled={isFormReadOnly} onClick={() => setFormData({...formData, trade_type: 'SELL'})} className={`flex-1 py-1 rounded-md text-[11px] font-black ${formData.trade_type === 'SELL' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400'}`}>매도</button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1">
                <input type="text" disabled={isFormReadOnly} placeholder="종목명" className={`col-span-3 ${inputBaseStyle} ${phColor} disabled:opacity-70`} value={formData.stock_name} onChange={e => setFormData({...formData, stock_name: e.target.value})} required />
                <input type="text" disabled={isFormReadOnly} placeholder="코드" className={`col-span-1 ${inputBaseStyle} ${phColor} disabled:opacity-70`} value={formData.stock_code} onChange={e => setFormData({...formData, stock_code: e.target.value})} />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="수량" className={`${inputBaseStyle} ${phColor} disabled:opacity-70`} value={isFormReadOnly ? formatNumberForDisplay(formData.quantity) : formData.quantity} onChange={e => setFormData({...formData, quantity: e.target.value})} required />
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="단가" className={`${inputBaseStyle} ${phColor} disabled:opacity-70`} value={isFormReadOnly ? formatNumberForDisplay(formData.unit_price) : formData.unit_price} onChange={e => setFormData({...formData, unit_price: e.target.value})} required />
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="수수료" className={`${inputBaseStyle} ${phColor} disabled:opacity-70`} value={isFormReadOnly ? formatNumberForDisplay(formData.fee) : formData.fee} onChange={e => setFormData({...formData, fee: e.target.value})} />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="세금" className={`${inputBaseStyle} ${phColor} disabled:opacity-70`} value={isFormReadOnly ? formatNumberForDisplay(formData.tax) : formData.tax} onChange={e => setFormData({...formData, tax: e.target.value})} />
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="수익금액" className={`${inputBaseStyle} ${phColor} disabled:opacity-70`} value={isFormReadOnly ? formatNumberForDisplay(formData.profit) : formData.profit} onChange={e => setFormData({...formData, profit: e.target.value})} />
                <input type={isFormReadOnly ? "text" : "number"} disabled={isFormReadOnly} placeholder="금액" className="p-2 rounded-lg text-[13px] font-black outline-none border bg-blue-50 text-blue-700 border-blue-200 disabled:opacity-70" value={isFormReadOnly ? formatNumberForDisplay(formData.total_amount) : formData.total_amount} onChange={e => setFormData({...formData, total_amount: e.target.value})} />
              </div>

              <div className="flex gap-1.5">
                <textarea disabled={isFormReadOnly} className={`flex-1 h-[42px] resize-none ${inputBaseStyle} ${phColor} disabled:opacity-70`} value={formData.memo} onChange={e => setFormData({...formData, memo: e.target.value})} placeholder="메모" />
                <div className={`flex gap-1 ${editingId ? 'w-[100px]' : 'w-[50px]'} transition-all`}>
                  {isFormReadOnly ? (
                    <>
                      <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setIsFormReadOnly(false); }} className="flex-1 rounded-lg font-black text-white text-[11px] shadow-lg bg-orange-600">수정</button>
                      <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); resetForm(); }} className="flex-1 rounded-lg font-black text-[11px] border border-slate-300">닫기</button>
                    </>
                  ) : (
                    <>
                      <button type="submit" className={`flex-1 rounded-lg font-black text-white text-[13px] shadow-lg active:scale-95 ${editingId ? 'bg-orange-600' : (formData.trade_type === 'BUY' ? 'bg-red-600' : 'bg-blue-600')}`}>
                        {editingId ? "수정" : "저장"}
                      </button>
                      {editingId && <button type="button" onClick={resetForm} className="flex-1 rounded-lg font-black text-[11px] border border-slate-300">취소</button>}
                    </>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {!embedded && <header className={`w-full border-b p-4 flex flex-col shrink-0 ${isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-black italic tracking-tighter text-blue-500">Stock</h1>
            <div className="flex gap-3 ml-2">
              <Link href="/" className="flex items-center justify-center hover:opacity-70 transition-opacity">
                <img src="/GV80.jpg" alt="GV80" className="w-7 h-7 rounded-lg shadow-sm" />
              </Link>
              <Link href="/home" className="flex items-center justify-center hover:opacity-70 transition-opacity">
                <img src="/House.png" alt="홈지출내역" className="w-7 h-7 rounded-lg shadow-sm"/>
              </Link>
            </div>
          </div>
          <button onClick={toggleDarkMode} className="text-[9px] font-black px-1.5 py-0.5 rounded border">{isDarkMode ? 'LIGHT' : 'DARK'}</button>
        </div>
      </header>}

      <main className="flex-1 flex flex-col min-h-0 min-w-0">
        <div className="flex items-center justify-between gap-3 p-2 border-b border-dashed border-slate-300 dark:border-slate-700">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="shrink-0 text-sm font-black"><span className="inline-block ml-2">총 수익 :</span><span className={`ml-1 ${totalProfit >= 0 ? 'text-orange-500' : 'text-blue-600'}`}>{totalProfit.toLocaleString()}원</span></div>
            <select
              aria-label="종목 필터"
              value={activeStockKey}
              onChange={event => setSelectedStockKey(event.target.value)}
              className={`min-w-0 flex-1 rounded-xl border px-2 py-2 text-xs font-bold outline-none ${isDarkMode ? 'bg-[#1e293b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-800'}`}
            >
              <option value="">전체 종목</option>
              {stockOptions.map(option => (
                <option key={option.key} value={option.key}>
                  {option.stockName || "종목명 없음"} ({option.stockCode || "코드 없음"})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => { resetForm(); setIsFormModalOpen(true); }}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-black text-white shadow active:scale-95"
          >
            + 신규
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
          <div className="flex flex-col gap-2 w-full">
            {filteredLogs.map(log => {
              const currentPrice = currentPrices[log.stock_code] || 0;
              //const liveProfitRate = currentPrice > 0 ? ((currentPrice - log.unit_price) / log.unit_price * 100).toFixed(2) : null;
              return (
                <div key={log.id} onClick={() => openView(log)} onDoubleClick={(event) => { event.stopPropagation(); startEdit(log); }} title="클릭하여 상세보기, 더블클릭하여 수정" className={`flex items-start p-3 rounded-2xl border transition-all cursor-pointer w-full ${editingId === log.id ? 'border-orange-500 bg-orange-50/10' : (isDarkMode ? (log.trade_type === 'SELL' ? 'bg-slate-700 border-slate-800' : 'bg-[#1e293b] border-slate-800') : (log.trade_type === 'SELL' ? 'bg-slate-200 shadow-sm border-slate-200' : 'bg-white shadow-sm border-slate-200'))}`}>
                  <div style={{ width: '13%' }} className="flex flex-col text-center mt-1 shrink-0">
                    <span className="text-[13px] font-bold opacity-70 leading-none">{log.trade_date.substring(0, 4)}</span>
                    <span className="text-[14px] font-black opacity-80 tracking-tighter mt-0.5">{log.trade_date.substring(5).replace('-', '.')}</span>
                    {log.stock_code && <span className="text-[10px] font-bold mt-1 px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 opacity-60 truncate">{log.stock_code}</span>}
                  </div>
                  
                  <div style={{ width: '40%' }} className="px-2 min-w-0 flex-1">
                    <div className="flex items-center gap-1 overflow-hidden">
                      <div onClick={(e) => openExternalFinance(e, log.stock_name, log.stock_code)} className="font-black text-[16px] tracking-tight truncate text-blue-600 hover:underline">{log.stock_name}</div>
                      {log.stock_code && <button onClick={(e) => fetchRealTimePrice(e, log)} className="text-[12px] opacity-50 p-0.5">🔍</button>}
                    </div>
                    <div className="text-[12px] opacity-70 font-medium break-words leading-tight mt-0.5">{log.memo || '-'}</div>
                  </div>

                  <div style={{ width: '10%' }} className="text-center mt-1.5 shrink-0">
                    <span className={`text-[12px] font-black px-1.5 py-0.5 rounded ${log.trade_type === 'BUY' ? 'bg-red-500/10 text-red-500' : 'bg-blue-500/10 text-blue-500'}`}>{log.trade_type === 'BUY' ? '매수' : '매도'}</span>
                  </div>

                  <div style={{ width: '32%' }} className="text-right shrink-0">
                    <div className="text-[15px] font-black tracking-tight">{log.total_amount.toLocaleString()}원</div>
                    <div className="text-[14px] font-bold opacity-70">{log.quantity}주 / {log.unit_price.toLocaleString()}원</div>
                    {log.profit > 0 ? (
                      <div className="text-[16px] font-black mt-0.5 text-red-500">{log.profit > 0 ? '+' : ''}{log.profit.toLocaleString()}</div>
                    ) : null}
                    {currentPrice > 0 && (
                      (() => {
                        const boughtQty = Number(log.quantity) || 0;
                        const boughtUnit = Number(log.unit_price) || 0;
                        const investedTotal = Number(log.total_amount) || (boughtQty * boughtUnit);
                        const currentTotal = boughtQty * currentPrice;
                        const profitDiff = currentTotal - investedTotal;
                        const profitDiffPct = investedTotal > 0 ? (profitDiff / investedTotal) * 100 : 0;
                        const profitClass = profitDiff >= 0 ? 'text-orange-600' : 'text-blue-600';
                        return (
                          <div className="mt-1 text-[13px] leading-tight text-right text-slate-600">
                            【현재】{currentTotal.toLocaleString()}
                            <br />
                            【손익】<span className={profitClass}>{profitDiff >= 0 ? '+' : ''}{profitDiff.toLocaleString()}
                            <br />({profitDiffPct.toFixed(2)}%)</span>
                          </div>
                        );
                      })()
                    )}
                  </div>

                  <div className="w-[20px] flex justify-end mt-1.5 shrink-0 ml-1">
                    <button onClick={(e) => { e.stopPropagation(); openDeleteModal(log.id); }} className="opacity-30 hover:opacity-100 hover:text-red-500 text-xs p-1">✕</button>
                  </div>
                </div>
              );
            })}
            {filteredLogs.length === 0 && <div className="text-center py-20 opacity-30 font-bold text-sm uppercase">No Records</div>}
          </div>
        </div>
      </main>

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      `}</style>
    </div>
  );
}