import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  useGetMarketPrices,
  useGetOpenTrades,
  useCreateTrade,
  useCloseTrade,
  useGetTrades,
  getGetOpenTradesQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetTradesQueryKey,
  useGetWallet,
  getGetWalletQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowUp, ArrowDown, X, History, Layers, TrendingUp, TrendingDown,
  Maximize2, ChevronDown, Info,
} from "lucide-react";
import { createChart, IChartApi, ISeriesApi, ColorType, CandlestickSeries, HistogramSeries, LineSeries, Time } from "lightweight-charts";
import { format } from "date-fns";
import { useAccountStore, type DemoTrade } from "@/store/account-store";

const BASE_URL = import.meta.env.BASE_URL ?? "/";

const SYMBOL_COLORS: Record<string, string> = {
  BTCUSD: "#F97316", XAUUSD: "#F59E0B", EURUSD: "#6366F1",
  GBPUSD: "#10B981", USDJPY: "#3B82F6", ETHUSD: "#8B5CF6",
  GBPJPY: "#EC4899", AUDUSD: "#14B8A6", USDCAD: "#F43F5E",
  USDCHF: "#A78BFA", NZDUSD: "#34D399", BNBUSD: "#FBBF24",
  SOLUSD: "#60A5FA",
};

const SYMBOL_GROUPS = {
  Forex: ["EURUSD", "GBPUSD", "USDJPY", "GBPJPY", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD"],
  Crypto: ["BTCUSD", "ETHUSD", "BNBUSD", "SOLUSD"],
  Commodities: ["XAUUSD"],
};

const ALL_SYMBOLS = ["BTCUSD", "XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "ETHUSD"] as const;

const TIMEFRAMES = [
  { label: "5s", value: "S5" },
  { label: "15s", value: "S15" },
  { label: "30s", value: "S30" },
  { label: "1m", value: "M1" },
  { label: "3m", value: "M3" },
  { label: "5m", value: "M5" },
  { label: "15m", value: "M15" },
  { label: "30m", value: "M30" },
  { label: "45m", value: "M45" },
  { label: "1H", value: "H1" },
  { label: "2H", value: "H2" },
  { label: "4H", value: "H4" },
  { label: "D", value: "D1" },
  { label: "W", value: "W1" },
  { label: "M", value: "MN" },
];

const dp = (s: string) => ["EURUSD", "GBPUSD", "USDJPY", "GBPJPY", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD"].includes(s) ? 4 : 2;

const n = (v: unknown): number => {
  const num = Number(v);
  return isNaN(num) ? 0 : num;
};
const fmt = (v: unknown, decimals: number) => n(v).toFixed(decimals);
const fmtKes = (v: unknown) => n(v).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number; }

function calcEMA(data: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const result: (number | null)[] = Array(data.length).fill(null);
  let ema: number | null = null;
  for (let i = 0; i < data.length; i++) {
    if (ema === null) {
      if (i >= period - 1) {
        ema = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
        result[i] = ema;
      }
    } else {
      ema = data[i] * k + ema * (1 - k);
      result[i] = ema;
    }
  }
  return result;
}

function calcSMA(data: number[], period: number): (number | null)[] {
  return data.map((_, i) => i >= period - 1 ? data.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0) / period : null);
}

type IndicatorKey = "ema9" | "ema21" | "sma50" | "sma200" | "volume";

interface TvChartProps {
  symbol: string;
  timeframe: string;
  indicators: Record<IndicatorKey, boolean>;
}

function TvChart({ symbol, timeframe, indicators }: TvChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const volContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const volChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick", Time> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram", Time> | null>(null);
  const ema9Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const ema21Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const sma50Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const sma200Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [livePrice, setLivePrice] = useState<{ bid: number; ask: number } | null>(null);
  const [ohlc, setOhlc] = useState<{ o: number; h: number; l: number; c: number } | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const color = SYMBOL_COLORS[symbol] || "#6366F1";
  const decimals = dp(symbol);

  const fetchCandles = useCallback(async () => {
    try {
      const apiBase = BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${apiBase}/api/market/candles/${symbol}/${timeframe}?limit=300`);
      if (!res.ok) return;
      const data: Candle[] = await res.json();
      setCandles(data);
      if (data.length > 0) {
        const last = data[data.length - 1];
        setOhlc({ o: last.open, h: last.high, l: last.low, c: last.close });
      }
    } catch { }
  }, [symbol, timeframe]);

  const fetchPrice = useCallback(async () => {
    try {
      const apiBase = BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${apiBase}/api/market/prices`);
      if (!res.ok) return;
      const data: { symbol: string; bid: number; ask: number }[] = await res.json();
      const p = data.find((d) => d.symbol === symbol);
      if (p) setLivePrice({ bid: p.bid, ask: p.ask });
    } catch { }
  }, [symbol]);

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9ca3af",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.04)" },
        horzLines: { color: "rgba(255,255,255,0.04)" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.08)",
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.08)",
        timeVisible: true,
        secondsVisible: true,
      },
      crosshair: { mode: 1 },
      handleScroll: true,
      handleScale: true,
    });

    const cs = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });

    const e9 = chart.addSeries(LineSeries, {
      color: "#f59e0b",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    const e21 = chart.addSeries(LineSeries, {
      color: "#60a5fa",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    const s50 = chart.addSeries(LineSeries, {
      color: "#a78bfa",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    const s200 = chart.addSeries(LineSeries, {
      color: "#f87171",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = cs;
    ema9Ref.current = e9;
    ema21Ref.current = e21;
    sma50Ref.current = s50;
    sma200Ref.current = s200;

    chart.subscribeCrosshairMove((param) => {
      if (param.seriesData && candleSeriesRef.current) {
        const bar = param.seriesData.get(candleSeriesRef.current) as any;
        if (bar) setOhlc({ o: bar.open, h: bar.high, l: bar.low, c: bar.close });
      }
    });

    const ro = new ResizeObserver(() => {
      if (containerRef.current) chart.applyOptions({ width: containerRef.current.clientWidth, height: containerRef.current.clientHeight });
    });
    ro.observe(containerRef.current);

    return () => { ro.disconnect(); chart.remove(); };
  }, [symbol]);

  useEffect(() => {
    if (!volContainerRef.current) return;
    if (!indicators.volume) { if (volChartRef.current) { volChartRef.current.remove(); volChartRef.current = null; volSeriesRef.current = null; } return; }

    const vc = createChart(volContainerRef.current, {
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#9ca3af", fontSize: 10 },
      grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.03)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.06)", scaleMargins: { top: 0.1, bottom: 0 } },
      timeScale: { borderColor: "rgba(255,255,255,0.06)", timeVisible: true, secondsVisible: true },
      crosshair: { mode: 1 },
      handleScroll: true,
      handleScale: false,
    });
    const vs = vc.addSeries(HistogramSeries, {
      color: "#3b82f680",
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    volChartRef.current = vc;
    volSeriesRef.current = vs;

    const ro = new ResizeObserver(() => {
      if (volContainerRef.current) vc.applyOptions({ width: volContainerRef.current.clientWidth, height: volContainerRef.current.clientHeight });
    });
    ro.observe(volContainerRef.current);
    return () => { ro.disconnect(); vc.remove(); volChartRef.current = null; volSeriesRef.current = null; };
  }, [indicators.volume]);

  useEffect(() => {
    if (!candleSeriesRef.current || !candles.length) return;
    const sorted = [...candles].sort((a, b) => a.time - b.time);
    const deduped: Candle[] = [];
    sorted.forEach((c) => {
      if (!deduped.length || deduped[deduped.length - 1].time !== c.time) deduped.push(c);
    });
    const lwData = deduped.map((c) => ({
      time: Math.floor(c.time / 1000) as Time,
      open: c.open, high: c.high, low: c.low, close: c.close,
    }));
    candleSeriesRef.current.setData(lwData);
    chartRef.current?.timeScale().fitContent();

    if (volSeriesRef.current) {
      const volData = deduped.map((c) => ({
        time: Math.floor(c.time / 1000) as Time,
        value: c.volume,
        color: c.close >= c.open ? "#22c55e40" : "#ef444440",
      }));
      volSeriesRef.current.setData(volData);
    }

    const closes = deduped.map((c) => c.close);

    if (ema9Ref.current) {
      const vals = calcEMA(closes, 9);
      ema9Ref.current.setData(
        deduped.map((c, i) => ({ time: Math.floor(c.time / 1000) as Time, value: vals[i] ?? deduped[i].close })).filter((_, i) => vals[i] !== null)
      );
      ema9Ref.current.applyOptions({ visible: indicators.ema9 });
    }
    if (ema21Ref.current) {
      const vals = calcEMA(closes, 21);
      ema21Ref.current.setData(
        deduped.map((c, i) => ({ time: Math.floor(c.time / 1000) as Time, value: vals[i] ?? deduped[i].close })).filter((_, i) => vals[i] !== null)
      );
      ema21Ref.current.applyOptions({ visible: indicators.ema21 });
    }
    if (sma50Ref.current) {
      const vals = calcSMA(closes, 50);
      sma50Ref.current.setData(
        deduped.map((c, i) => ({ time: Math.floor(c.time / 1000) as Time, value: vals[i] ?? deduped[i].close })).filter((_, i) => vals[i] !== null)
      );
      sma50Ref.current.applyOptions({ visible: indicators.sma50 });
    }
    if (sma200Ref.current) {
      const vals = calcSMA(closes, 200);
      sma200Ref.current.setData(
        deduped.map((c, i) => ({ time: Math.floor(c.time / 1000) as Time, value: vals[i] ?? deduped[i].close })).filter((_, i) => vals[i] !== null)
      );
      sma200Ref.current.applyOptions({ visible: indicators.sma200 });
    }
  }, [candles, indicators]);

  useEffect(() => {
    if (ema9Ref.current) ema9Ref.current.applyOptions({ visible: indicators.ema9 });
    if (ema21Ref.current) ema21Ref.current.applyOptions({ visible: indicators.ema21 });
    if (sma50Ref.current) sma50Ref.current.applyOptions({ visible: indicators.sma50 });
    if (sma200Ref.current) sma200Ref.current.applyOptions({ visible: indicators.sma200 });
  }, [indicators]);

  useEffect(() => {
    fetchCandles();
    fetchPrice();
    pollingRef.current = setInterval(() => {
      fetchCandles();
      fetchPrice();
    }, 2000);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [fetchCandles, fetchPrice]);

  return (
    <div className="flex flex-col h-full">
      {ohlc && (
        <div className="flex items-center gap-4 px-4 pt-2 pb-1 text-xs font-mono flex-wrap gap-y-1">
          <span className="text-muted-foreground">O <span className="text-foreground">{fmt(ohlc.o, decimals)}</span></span>
          <span className="text-muted-foreground">H <span className="text-green-400">{fmt(ohlc.h, decimals)}</span></span>
          <span className="text-muted-foreground">L <span className="text-red-400">{fmt(ohlc.l, decimals)}</span></span>
          <span className="text-muted-foreground">C <span className={ohlc.c >= ohlc.o ? "text-green-400" : "text-red-400"}>{fmt(ohlc.c, decimals)}</span></span>
          {livePrice && (
            <>
              <span className="text-muted-foreground ml-2">Bid <span className="text-red-400">{fmt(livePrice.bid, decimals)}</span></span>
              <span className="text-muted-foreground">Ask <span className="text-green-400">{fmt(livePrice.ask, decimals)}</span></span>
            </>
          )}
          {indicators.ema9 && <span className="text-amber-400">EMA9</span>}
          {indicators.ema21 && <span className="text-blue-400">EMA21</span>}
          {indicators.sma50 && <span className="text-violet-400">SMA50</span>}
          {indicators.sma200 && <span className="text-red-400">SMA200</span>}
        </div>
      )}
      <div ref={containerRef} className={`w-full ${indicators.volume ? "flex-[3]" : "flex-1"}`} style={{ minHeight: 0 }} />
      {indicators.volume && (
        <div ref={volContainerRef} className="w-full flex-1" style={{ minHeight: 0 }} />
      )}
    </div>
  );
}

export default function Trade() {
  const { mode, demoBalance, demoTrades, openDemoTrade, closeDemoTrade } = useAccountStore();
  const isDemo = mode === "demo";

  const [symbol, setSymbol] = useState<string>("BTCUSD");
  const [timeframe, setTimeframe] = useState("M5");
  const [direction, setDirection] = useState<"buy" | "sell">("buy");
  const [lotSize, setLotSize] = useState("0.01");
  const [amount, setAmount] = useState("1000");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [activeTab, setActiveTab] = useState<"positions" | "history">("positions");
  const [symbolMenuOpen, setSymbolMenuOpen] = useState(false);
  const [indicators, setIndicators] = useState<Record<IndicatorKey, boolean>>({
    ema9: false, ema21: false, sma50: false, sma200: false, volume: true,
  });
  const [indicatorMenuOpen, setIndicatorMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const chartWrapRef = useRef<HTMLDivElement>(null);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: prices, refetch: refetchPrices } = useGetMarketPrices({ query: { queryKey: [], refetchInterval: 2000 } });
  const { data: openTradesReal, refetch: refetchOpen } = useGetOpenTrades({ query: { queryKey: [], refetchInterval: 3000, enabled: !isDemo } });
  const { data: allTradesReal, refetch: refetchAll } = useGetTrades({ query: { queryKey: [], refetchInterval: 5000, enabled: !isDemo } });
  const { data: wallet } = useGetWallet({ query: { queryKey: [], refetchInterval: 5000, enabled: !isDemo } });
  const createTrade = useCreateTrade();
  const closeTrade = useCloseTrade();

  const currentPrice = prices?.find((p) => p.symbol === symbol);

  const decimals = dp(symbol);

  const spread = currentPrice ? n(currentPrice.ask) - n(currentPrice.bid) : 0;
  const commission = n(amount) * 0.0001;
  const swap = n(amount) * 0.00002;
  const margin = n(amount) * 0.01;

  const demoOpenTrades = useMemo(() => demoTrades.filter((t) => t.status === "open"), [demoTrades]);
  const demoClosedTrades = useMemo(() => demoTrades.filter((t) => t.status === "closed"), [demoTrades]);
  const realClosedTrades = useMemo(() => (allTradesReal ?? []).filter((t) => t.status === "closed"), [allTradesReal]);

  const openTrades = isDemo ? demoOpenTrades : (openTradesReal ?? []);
  const closedTrades = isDemo ? demoClosedTrades : realClosedTrades;

  const totalFloatPL = useMemo(() => {
    if (isDemo) {
      return demoOpenTrades.reduce((sum, t) => {
        if (!prices) return sum;
        const cp = prices.find((p) => p.symbol === t.symbol);
        if (!cp) return sum + (t.profitLoss ?? 0);
        const cur = t.direction === "buy" ? n(cp.bid) : n(cp.ask);
        let pl: number;
        if (t.direction === "buy") pl = t.amount * ((cur - t.entryPrice) / t.entryPrice);
        else pl = t.amount * ((t.entryPrice - cur) / t.entryPrice);
        return sum + pl;
      }, 0);
    } else {
      return (openTradesReal ?? []).reduce((sum, t) => sum + n(t.profitLoss), 0);
    }
  }, [isDemo, demoOpenTrades, openTradesReal, prices]);

  const balance = isDemo ? demoBalance : n(wallet?.balance);

  useEffect(() => {
    if (!currentPrice) return;
    const price = direction === "buy" ? n(currentPrice.ask) : n(currentPrice.bid);
    const slOff = price * 0.005;
    const tpOff = price * 0.01;
    if (direction === "buy") {
      setStopLoss((price - slOff).toFixed(decimals));
      setTakeProfit((price + tpOff).toFixed(decimals));
    } else {
      setStopLoss((price + slOff).toFixed(decimals));
      setTakeProfit((price - tpOff).toFixed(decimals));
    }
  }, [direction, symbol]);

  const handleOpen = () => {
    const numAmt = Number(amount);
    if (isNaN(numAmt) || numAmt < 100) {
      toast({ title: "Invalid amount", description: "Minimum trade amount is 100 KES.", variant: "destructive" });
      return;
    }
    const numLot = Number(lotSize);
    if (isNaN(numLot) || numLot <= 0) {
      toast({ title: "Invalid lot size", variant: "destructive" });
      return;
    }
    const slNum = stopLoss ? Number(stopLoss) : null;
    const tpNum = takeProfit ? Number(takeProfit) : null;

    if (!currentPrice) {
      toast({ title: "Price unavailable", variant: "destructive" });
      return;
    }

    const entryPrice = direction === "buy" ? n(currentPrice.ask) : n(currentPrice.bid);

    if (isDemo) {
      if (numAmt > demoBalance) {
        toast({ title: "Insufficient demo balance", variant: "destructive" });
        return;
      }
      const trade = openDemoTrade({ symbol, direction, amount: numAmt, lotSize: numLot, entryPrice, stopLoss: slNum, takeProfit: tpNum });
      if (trade) {
        toast({ title: "✓ Demo trade opened", description: `${direction.toUpperCase()} ${symbol} — ${numAmt.toLocaleString()} KES` });
        setActiveTab("positions");
      }
    } else {
      const payload: any = { symbol, direction, amount: numAmt, lotSize: numLot };
      if (slNum != null) payload.stopLoss = slNum;
      if (tpNum != null) payload.takeProfit = tpNum;
      createTrade.mutate({ data: payload }, {
        onSuccess: () => {
          toast({ title: "✓ Trade opened", description: `${direction.toUpperCase()} ${symbol} — ${numAmt.toLocaleString()} KES` });
          queryClient.invalidateQueries({ queryKey: getGetOpenTradesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetTradesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetWalletQueryKey() });
          setActiveTab("positions");
        },
        onError: (err: any) => {
          toast({ title: "Trade Failed", description: err?.data?.error || err?.message || "Trade failed", variant: "destructive" });
        },
      });
    }
  };

  const handleClose = (id: number) => {
    if (isDemo) {
      if (!currentPrice) return;
      const closeP = direction === "buy" ? n(currentPrice.bid) : n(currentPrice.ask);
      const trade = demoTrades.find((t) => t.id === id);
      if (!trade) return;
      const cp = prices?.find((p) => p.symbol === trade.symbol);
      const actualClose = cp ? (trade.direction === "buy" ? n(cp.bid) : n(cp.ask)) : closeP;
      const closed = closeDemoTrade(id, actualClose);
      if (closed) {
        const pl = closed.profitLoss ?? 0;
        toast({ title: "✓ Demo trade closed", description: `P/L: ${pl >= 0 ? "+" : ""}${pl.toFixed(2)} KES` });
      }
    } else {
      closeTrade.mutate({ id }, {
        onSuccess: (data: any) => {
          const pl = data?.profitLoss;
          const plStr = pl != null ? ` | P/L: ${n(pl) >= 0 ? "+" : ""}${n(pl).toFixed(2)} KES` : "";
          toast({ title: "✓ Trade closed", description: `Position closed${plStr}` });
          queryClient.invalidateQueries({ queryKey: getGetOpenTradesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetTradesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetWalletQueryKey() });
        },
        onError: (err: any) => {
          toast({ title: "Close Failed", description: err?.data?.error || err?.message || "Close failed", variant: "destructive" });
        },
      });
    }
  };

  const handleCloseAll = () => {
    if (isDemo) {
      openTrades.forEach((t) => handleClose((t as DemoTrade).id));
    } else {
      (openTradesReal ?? []).forEach((t) => handleClose(t.id));
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      chartWrapRef.current?.requestFullscreen().catch(() => { });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => { });
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const fn = () => { if (!document.fullscreenElement) setIsFullscreen(false); };
    document.addEventListener("fullscreenchange", fn);
    return () => document.removeEventListener("fullscreenchange", fn);
  }, []);

  const toggleIndicator = (key: IndicatorKey) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const indicatorList: { key: IndicatorKey; label: string; color: string }[] = [
    { key: "ema9", label: "EMA 9", color: "text-amber-400" },
    { key: "ema21", label: "EMA 21", color: "text-blue-400" },
    { key: "sma50", label: "SMA 50", color: "text-violet-400" },
    { key: "sma200", label: "SMA 200", color: "text-red-400" },
    { key: "volume", label: "Volume", color: "text-sky-400" },
  ];

  const allSymbols = Object.values(SYMBOL_GROUPS).flat();

  return (
    <div className="flex flex-col h-full overflow-auto bg-background">
      <div className="p-3 space-y-3 max-w-[1800px] mx-auto w-full">

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-3">

          {/* Chart Panel */}
          <motion.div
            ref={chartWrapRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card rounded-2xl overflow-hidden flex flex-col bg-background"
            style={{ minHeight: 500 }}
          >
            {/* Chart Toolbar */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border flex-wrap gap-y-2">

              {/* Symbol Selector */}
              <div className="relative">
                <button
                  onClick={() => setSymbolMenuOpen(!symbolMenuOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background/60 border border-border text-sm font-bold hover:bg-accent transition-colors"
                  style={{ color: SYMBOL_COLORS[symbol] || "#fff" }}
                >
                  {symbol}
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </button>
                <AnimatePresence>
                  {symbolMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={{ duration: 0.12 }}
                      className="absolute top-full left-0 mt-1 z-50 glass-card rounded-xl p-2 shadow-xl min-w-[180px]"
                    >
                      {Object.entries(SYMBOL_GROUPS).map(([group, syms]) => (
                        <div key={group} className="mb-2">
                          <p className="text-[10px] text-muted-foreground uppercase tracking-widest px-2 mb-1">{group}</p>
                          {syms.filter((s) => ALL_SYMBOLS.includes(s as any)).map((s) => (
                            <button
                              key={s}
                              onClick={() => { setSymbol(s); setSymbolMenuOpen(false); }}
                              className={`w-full text-left px-2 py-1.5 rounded-lg text-sm font-semibold transition-colors hover:bg-accent ${symbol === s ? "bg-primary/10" : ""}`}
                              style={{ color: SYMBOL_COLORS[s] || "inherit" }}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {currentPrice && (
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold font-mono" style={{ color: SYMBOL_COLORS[symbol] }}>
                    {n(currentPrice.bid).toLocaleString("en", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
                  </span>
                  <span className={`flex items-center gap-0.5 text-xs font-semibold px-1.5 py-0.5 rounded-md ${n(currentPrice.changePercent24h) >= 0 ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}>
                    {n(currentPrice.changePercent24h) >= 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                    {Math.abs(n(currentPrice.changePercent24h)).toFixed(2)}%
                  </span>
                </div>
              )}

              <div className="flex-1" />

              {/* Timeframes */}
              <div className="flex items-center gap-0.5 flex-wrap">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf.value}
                    onClick={() => setTimeframe(tf.value)}
                    className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors ${timeframe === tf.value ? "bg-primary/15 text-primary border border-primary/30" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              {/* Indicators */}
              <div className="relative">
                <button
                  onClick={() => setIndicatorMenuOpen(!indicatorMenuOpen)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                >
                  Indicators <ChevronDown className="w-3 h-3" />
                </button>
                <AnimatePresence>
                  {indicatorMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={{ duration: 0.12 }}
                      className="absolute top-full right-0 mt-1 z-50 glass-card rounded-xl p-2 shadow-xl min-w-[160px]"
                    >
                      {indicatorList.map(({ key, label, color }) => (
                        <button
                          key={key}
                          onClick={() => toggleIndicator(key)}
                          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors hover:bg-accent ${indicators[key] ? "bg-primary/5" : ""}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${indicators[key] ? "bg-current" : "border border-current opacity-40"} ${color}`} />
                          <span className={indicators[key] ? color : "text-muted-foreground"}>{label}</span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                onClick={toggleFullscreen}
                className="w-7 h-7 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Chart */}
            <div className="flex-1" style={{ minHeight: 420 }}>
              <TvChart symbol={symbol} timeframe={timeframe} indicators={indicators} />
            </div>
          </motion.div>

          {/* Order Panel */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="glass-card rounded-2xl p-4 flex flex-col gap-3"
          >
            {/* Account badge */}
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Order Entry</h3>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isDemo ? "bg-amber-500/15 text-amber-400 border border-amber-500/20" : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/20"}`}>
                {isDemo ? "DEMO" : "REAL"}
              </span>
            </div>

            {/* Buy/Sell */}
            <div className="grid grid-cols-2 gap-1.5 bg-background/50 rounded-xl p-1">
              <button
                onClick={() => setDirection("buy")}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-bold transition-all ${direction === "buy" ? "bg-green-500 text-white shadow-lg shadow-green-500/20" : "text-muted-foreground hover:text-foreground"}`}
              >
                <TrendingUp className="w-4 h-4" /> BUY
              </button>
              <button
                onClick={() => setDirection("sell")}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-bold transition-all ${direction === "sell" ? "bg-red-500 text-white shadow-lg shadow-red-500/20" : "text-muted-foreground hover:text-foreground"}`}
              >
                <TrendingDown className="w-4 h-4" /> SELL
              </button>
            </div>

            {/* Bid / Ask */}
            {currentPrice && (
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-red-500/5 border border-red-500/15 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wide">Bid</p>
                  <p className="font-mono font-bold text-red-400 text-sm">{fmt(currentPrice.bid, decimals)}</p>
                </div>
                <div className="bg-green-500/5 border border-green-500/15 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wide">Ask</p>
                  <p className="font-mono font-bold text-green-400 text-sm">{fmt(currentPrice.ask, decimals)}</p>
                </div>
              </div>
            )}

            {/* Lot Size */}
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Lot Size</label>
              <Input type="number" value={lotSize} onChange={(e) => setLotSize(e.target.value)} placeholder="0.01" step="0.01" min="0.01" className="font-mono text-sm h-9 bg-background/60" />
              <div className="grid grid-cols-4 gap-1">
                {[0.01, 0.1, 0.5, 1].map((l) => (
                  <button key={l} onClick={() => setLotSize(String(l))} className={`py-1 text-xs rounded-lg border transition-colors ${lotSize === String(l) ? "border-primary/60 text-primary bg-primary/10" : "border-border hover:border-primary/40"}`}>{l}</button>
                ))}
              </div>
            </div>

            {/* Amount */}
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Amount (KES)</label>
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1000" className="font-mono text-base h-10 bg-background/60" />
              <div className="grid grid-cols-4 gap-1">
                {[500, 1000, 2000, 5000].map((a) => (
                  <button key={a} onClick={() => setAmount(String(a))} className={`py-1 text-xs rounded-lg border transition-colors ${amount === String(a) ? "border-primary/60 text-primary bg-primary/10" : "border-border hover:border-primary/40"}`}>
                    {a >= 1000 ? `${a / 1000}k` : a}
                  </button>
                ))}
              </div>
            </div>

            {/* SL / TP */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-red-400/80 uppercase tracking-wider">Stop Loss</label>
                <Input type="number" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} placeholder="Optional" className="font-mono text-xs h-8 bg-background/60 border-red-500/20" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-green-400/80 uppercase tracking-wider">Take Profit</label>
                <Input type="number" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} placeholder="Optional" className="font-mono text-xs h-8 bg-background/60 border-green-500/20" />
              </div>
            </div>

            {/* Market Info */}
            <div className="bg-background/40 rounded-xl px-3 py-2 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Spread</span>
                <span className="font-mono">{spread.toFixed(decimals + 1)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Commission</span>
                <span className="font-mono">{commission.toFixed(2)} KES</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Swap</span>
                <span className="font-mono">{swap.toFixed(4)} KES</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Margin req.</span>
                <span className="font-mono">{margin.toFixed(2)} KES</span>
              </div>
              <div className="flex justify-between border-t border-border/40 pt-1.5">
                <span className="text-muted-foreground">{isDemo ? "Demo Balance" : "Balance"}</span>
                <span className="font-mono font-semibold">{fmtKes(balance)} KES</span>
              </div>
              {openTrades.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Float P/L</span>
                  <span className={`font-mono font-semibold ${totalFloatPL >= 0 ? "text-green-400" : "text-red-400"}`}>
                    {totalFloatPL >= 0 ? "+" : ""}{fmtKes(totalFloatPL)} KES
                  </span>
                </div>
              )}
            </div>

            <Button
              onClick={handleOpen}
              disabled={!isDemo && createTrade.isPending}
              className={`w-full h-11 font-bold text-sm ${direction === "buy" ? "bg-green-500 hover:bg-green-600" : "bg-red-500 hover:bg-red-600"} text-white shadow-lg`}
            >
              {(!isDemo && createTrade.isPending) ? "Processing…" : `${direction === "buy" ? "Buy" : "Sell"} ${symbol}`}
            </Button>
          </motion.div>
        </div>

        {/* Positions / History Panel */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="glass-card rounded-2xl p-4"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1 border-b border-transparent">
              <button
                onClick={() => setActiveTab("positions")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${activeTab === "positions" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
              >
                <Layers className="w-4 h-4" />
                Open Positions
                {openTrades.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary/20 text-primary text-xs font-bold">{openTrades.length}</span>
                )}
              </button>
              <button
                onClick={() => setActiveTab("history")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${activeTab === "history" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
              >
                <History className="w-4 h-4" />
                History
                {closedTrades.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-xs font-bold">{closedTrades.length}</span>
                )}
              </button>
            </div>
            {activeTab === "positions" && openTrades.length > 1 && (
              <Button size="sm" variant="outline" onClick={handleCloseAll} className="h-7 text-xs border-destructive/30 text-destructive hover:bg-destructive/10">
                Close All
              </Button>
            )}
          </div>

          {/* Open Positions */}
          {activeTab === "positions" && (
            openTrades.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border/30">
                      <TableHead className="text-xs">Symbol</TableHead>
                      <TableHead className="text-xs">Dir</TableHead>
                      <TableHead className="text-xs">Lots</TableHead>
                      <TableHead className="text-xs">Amount</TableHead>
                      <TableHead className="text-xs">Entry</TableHead>
                      <TableHead className="text-xs">Current</TableHead>
                      <TableHead className="text-xs text-red-400">SL</TableHead>
                      <TableHead className="text-xs text-green-400">TP</TableHead>
                      <TableHead className="text-xs text-right">Float P/L</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openTrades.map((trade: any) => {
                      const cp = prices?.find((p) => p.symbol === trade.symbol);
                      const entryP = n(trade.entryPrice);
                      const tradeAmt = n(trade.amount);
                      const currentP = cp ? (trade.direction === "buy" ? n(cp.bid) : n(cp.ask)) : null;

                      let floatPL: number | null = null;
                      if (cp && entryP > 0 && tradeAmt > 0 && currentP !== null) {
                        if (trade.direction === "buy") floatPL = tradeAmt * ((currentP - entryP) / entryP);
                        else floatPL = tradeAmt * ((entryP - currentP) / entryP);
                      } else if (trade.profitLoss != null) {
                        floatPL = n(trade.profitLoss);
                      }

                      return (
                        <TableRow key={trade.id} className="border-border/20 hover:bg-accent/30 transition-colors">
                          <TableCell className="font-bold text-sm" style={{ color: SYMBOL_COLORS[trade.symbol] }}>{trade.symbol}</TableCell>
                          <TableCell>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${trade.direction === "buy" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"}`}>
                              {(trade.direction ?? "buy").toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{n(trade.lotSize).toFixed(2)}</TableCell>
                          <TableCell className="font-mono text-xs">{tradeAmt.toLocaleString()} KES</TableCell>
                          <TableCell className="font-mono text-xs">{fmt(trade.entryPrice, dp(trade.symbol))}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{currentP != null ? fmt(currentP, dp(trade.symbol)) : "—"}</TableCell>
                          <TableCell className="font-mono text-xs text-red-400">{trade.stopLoss != null ? fmt(trade.stopLoss, dp(trade.symbol)) : "—"}</TableCell>
                          <TableCell className="font-mono text-xs text-green-400">{trade.takeProfit != null ? fmt(trade.takeProfit, dp(trade.symbol)) : "—"}</TableCell>
                          <TableCell className="text-right font-mono font-bold text-sm">
                            {floatPL != null ? (
                              <motion.span
                                key={Math.round(floatPL * 100)}
                                initial={{ opacity: 0.7 }}
                                animate={{ opacity: 1 }}
                                className={floatPL >= 0 ? "text-green-400" : "text-red-400"}
                              >
                                {floatPL >= 0 ? "+" : ""}{fmtKes(floatPL)} KES
                              </motion.span>
                            ) : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleClose(trade.id)}
                              disabled={!isDemo && closeTrade.isPending}
                              className="h-6 text-xs gap-1 border-border hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
                            >
                              <X className="w-3 h-3" /> Close
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="text-center py-10 text-muted-foreground text-sm">
                <Layers className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No open positions. Use the order panel to open a trade.
              </div>
            )
          )}

          {/* History */}
          {activeTab === "history" && (
            closedTrades.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border/30">
                      <TableHead className="text-xs">Date</TableHead>
                      <TableHead className="text-xs">Symbol</TableHead>
                      <TableHead className="text-xs">Dir</TableHead>
                      <TableHead className="text-xs">Amount</TableHead>
                      <TableHead className="text-xs">Entry</TableHead>
                      <TableHead className="text-xs">Close</TableHead>
                      <TableHead className="text-xs text-right">P/L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {closedTrades.map((trade: any) => {
                      const pl = trade.profitLoss != null ? n(trade.profitLoss) : null;
                      return (
                        <TableRow key={trade.id} className="border-border/20 hover:bg-accent/30 transition-colors">
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {format(new Date(trade.createdAt), "MM/dd HH:mm")}
                          </TableCell>
                          <TableCell className="font-bold text-xs" style={{ color: SYMBOL_COLORS[trade.symbol] }}>{trade.symbol}</TableCell>
                          <TableCell>
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${trade.direction === "buy" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"}`}>
                              {(trade.direction ?? "buy").toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-xs">{n(trade.amount).toLocaleString()} KES</TableCell>
                          <TableCell className="font-mono text-xs">{fmt(trade.entryPrice, dp(trade.symbol))}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{trade.closePrice != null ? fmt(trade.closePrice, dp(trade.symbol)) : "—"}</TableCell>
                          <TableCell className="text-right font-mono font-bold text-sm">
                            {pl != null ? (
                              <span className={pl >= 0 ? "text-green-400" : "text-red-400"}>
                                {pl >= 0 ? "+" : ""}{fmtKes(pl)} KES
                              </span>
                            ) : "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="text-center py-10 text-muted-foreground text-sm">
                <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No closed trades yet.
              </div>
            )
          )}
        </motion.div>
      </div>
    </div>
  );
}
