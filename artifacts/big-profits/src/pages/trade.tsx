import { useState, useMemo, useRef, useEffect } from "react";
import {
  useGetMarketPrices, useGetPriceHistory, useGetOpenTrades,
  useCreateTrade, useCloseTrade, useGetTrades,
  getGetOpenTradesQueryKey, getGetDashboardSummaryQueryKey, getGetTradesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { ArrowUp, ArrowDown, X, History, Layers } from "lucide-react";
import { createChart, IChartApi, ISeriesApi, ColorType, AreaSeries, Time } from "lightweight-charts";
import { format } from "date-fns";

const SYMBOL_COLORS: Record<string, string> = {
  BTCUSD: "#F97316", XAUUSD: "#F59E0B", EURUSD: "#6366F1",
  GBPUSD: "#10B981", USDJPY: "#3B82F6", ETHUSD: "#8B5CF6",
};

const ALL_SYMBOLS = ["BTCUSD", "XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "ETHUSD"] as const;

const dp = (s: string) => ["EURUSD", "GBPUSD", "USDJPY"].includes(s) ? 4 : 2;

// Safe number helpers — never throw even if value comes back as string/null/undefined
const n = (v: unknown): number => {
  const num = Number(v);
  return isNaN(num) ? 0 : num;
};
const fmt = (v: unknown, decimals: number) => n(v).toFixed(decimals);
const fmtKes = (v: unknown) => n(v).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function TvChart({ symbol, data }: {
  symbol: string;
  data: { time: number; value: number }[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Area", Time> | null>(null);
  const color = SYMBOL_COLORS[symbol] || "#ff444f";

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#6b7280" },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true },
      crosshair: { mode: 1 },
      handleScroll: true,
      handleScale: true,
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: color,
      topColor: `${color}30`,
      bottomColor: `${color}05`,
      lineWidth: 2,
      priceLineVisible: true,
      lastValueVisible: true,
    });
    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver(() => {
      if (containerRef.current) chart.applyOptions({ width: containerRef.current.clientWidth });
    });
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); chart.remove(); };
  }, [symbol]);

  useEffect(() => {
    if (!seriesRef.current || !data.length) return;
    const sorted = [...data].sort((a, b) => a.time - b.time);
    const deduped: { time: number; value: number }[] = [];
    sorted.forEach((p) => {
      if (!deduped.length || deduped[deduped.length - 1].time !== p.time) deduped.push(p);
    });
    seriesRef.current.setData(deduped as any);
    chartRef.current?.timeScale().fitContent();
  }, [data]);

  return <div ref={containerRef} className="w-full h-full" />;
}

export default function Trade() {
  const [symbol, setSymbol] = useState("BTCUSD");
  const [direction, setDirection] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("1000");
  const [lotSize, setLotSize] = useState("0.01");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [activeTab, setActiveTab] = useState<"positions" | "history">("positions");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: prices } = useGetMarketPrices({ query: { queryKey: [], refetchInterval: 3000 } });
  const { data: history } = useGetPriceHistory(symbol, {
    query: { queryKey: [], enabled: !!symbol, refetchInterval: 3000 },
  });
  const { data: openTrades } = useGetOpenTrades({ query: { queryKey: [], refetchInterval: 5000 } });
  const { data: allTrades } = useGetTrades({ query: { queryKey: [], refetchInterval: 10000 } });
  const createTrade = useCreateTrade();
  const closeTrade = useCloseTrade();

  const currentPrice = prices?.find((p) => p.symbol === symbol);

  const chartData = useMemo(() => {
    if (!history) return [];
    return history.map((h) => ({
      time: Math.floor(new Date(h.timestamp).getTime() / 1000),
      value: h.price,
    }));
  }, [history]);

  const closedTrades = useMemo(
    () => (allTrades ?? []).filter((t) => t.status === "closed"),
    [allTrades],
  );

  // Auto-fill SL/TP when symbol or direction changes
  useEffect(() => {
    if (!currentPrice) return;
    const price = direction === "buy" ? currentPrice.ask : currentPrice.bid;
    const decimals = dp(symbol);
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
      toast({ title: "Invalid lot size", description: "Enter a valid lot size.", variant: "destructive" });
      return;
    }
    const slNum = stopLoss ? Number(stopLoss) : undefined;
    const tpNum = takeProfit ? Number(takeProfit) : undefined;
    if (stopLoss && (slNum === undefined || isNaN(slNum))) {
      toast({ title: "Invalid stop loss", variant: "destructive" });
      return;
    }
    if (takeProfit && (tpNum === undefined || isNaN(tpNum))) {
      toast({ title: "Invalid take profit", variant: "destructive" });
      return;
    }

    const payload: any = { symbol, direction, amount: numAmt, lotSize: numLot };
    if (slNum != null) payload.stopLoss = slNum;
    if (tpNum != null) payload.takeProfit = tpNum;

    createTrade.mutate({ data: payload }, {
      onSuccess: () => {
        toast({ title: "✓ Trade opened", description: `${direction.toUpperCase()} ${symbol} — ${numAmt.toLocaleString()} KES` });
        queryClient.invalidateQueries({ queryKey: getGetOpenTradesQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetTradesQueryKey() });
        setActiveTab("positions");
      },
      onError: (err: any) => {
        toast({ title: "Trade Failed", description: err?.data?.error || err?.message || "Trade failed", variant: "destructive" });
      },
    });
  };

  const handleClose = (id: number) => {
    closeTrade.mutate({ id }, {
      onSuccess: (data: any) => {
        const pl = data?.profitLoss;
        const plStr = pl != null ? ` | P/L: ${n(pl) >= 0 ? "+" : ""}${n(pl).toFixed(2)} KES` : "";
        toast({ title: "✓ Trade closed", description: `Position closed${plStr}` });
        queryClient.invalidateQueries({ queryKey: getGetOpenTradesQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetTradesQueryKey() });
      },
      onError: (err: any) => {
        toast({ title: "Close Failed", description: err?.data?.error || err?.message || "Close failed", variant: "destructive" });
      },
    });
  };

  return (
    <div className="flex flex-col h-full overflow-auto">
      <div className="p-4 space-y-4 max-w-[1600px] mx-auto w-full">
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          {/* Chart area */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="xl:col-span-3 glass-card rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div className="flex items-center gap-4">
                <Select value={symbol} onValueChange={setSymbol}>
                  <SelectTrigger className="w-36 font-bold bg-background/60 border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_SYMBOLS.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {currentPrice && (
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold font-mono" style={{ color: SYMBOL_COLORS[symbol] }}>
                      {n(currentPrice.bid).toLocaleString("en", { minimumFractionDigits: dp(symbol), maximumFractionDigits: dp(symbol) })}
                    </span>
                    <span className={`flex items-center gap-1 text-sm font-semibold ${n(currentPrice.changePercent24h) >= 0 ? "text-green-500" : "text-red-500"}`}>
                      {n(currentPrice.changePercent24h) >= 0 ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
                      {Math.abs(n(currentPrice.changePercent24h)).toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {ALL_SYMBOLS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSymbol(s)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${symbol === s ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[380px] p-1">
              <TvChart symbol={symbol} data={chartData} />
            </div>
          </motion.div>

          {/* Order entry panel */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="glass-card rounded-2xl p-4 flex flex-col gap-3">
            <h3 className="font-bold text-sm">Order Entry</h3>

            {/* BUY / SELL toggle */}
            <div className="grid grid-cols-2 gap-1.5 bg-background/50 rounded-xl p-1">
              <button
                onClick={() => setDirection("buy")}
                className={`py-2.5 rounded-lg text-sm font-bold transition-all ${direction === "buy" ? "bg-green-500 text-white shadow-md" : "text-muted-foreground hover:text-foreground"}`}
              >
                BUY
              </button>
              <button
                onClick={() => setDirection("sell")}
                className={`py-2.5 rounded-lg text-sm font-bold transition-all ${direction === "sell" ? "bg-red-500 text-white shadow-md" : "text-muted-foreground hover:text-foreground"}`}
              >
                SELL
              </button>
            </div>

            {/* Bid/Ask */}
            {currentPrice && (
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-background/40 rounded-xl p-3 text-center">
                  <p className="text-xs text-muted-foreground mb-1">Bid</p>
                  <p className="font-mono font-bold text-red-500 text-sm">{fmt(currentPrice.bid, dp(symbol))}</p>
                </div>
                <div className="bg-background/40 rounded-xl p-3 text-center">
                  <p className="text-xs text-muted-foreground mb-1">Ask</p>
                  <p className="font-mono font-bold text-green-500 text-sm">{fmt(currentPrice.ask, dp(symbol))}</p>
                </div>
              </div>
            )}

            {/* Lot Size */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Lot Size</label>
              <Input
                type="number"
                value={lotSize}
                onChange={(e) => setLotSize(e.target.value)}
                placeholder="0.01"
                step="0.01"
                min="0.01"
                className="font-mono text-sm h-9 bg-background/60 border-border"
              />
              <div className="grid grid-cols-4 gap-1">
                {[0.01, 0.1, 0.5, 1].map((l) => (
                  <button
                    key={l}
                    onClick={() => setLotSize(String(l))}
                    className={`py-1 text-xs rounded-lg border transition-colors ${lotSize === String(l) ? "border-primary/60 text-primary bg-primary/10" : "border-border hover:border-primary/40 hover:text-primary"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Amount (KES)</label>
              <Input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1000"
                className="font-mono text-lg h-11 bg-background/60 border-border"
              />
              <div className="grid grid-cols-4 gap-1">
                {[500, 1000, 2000, 5000].map((a) => (
                  <button
                    key={a}
                    onClick={() => setAmount(String(a))}
                    className={`py-1 text-xs rounded-lg border transition-colors ${amount === String(a) ? "border-primary/60 text-primary bg-primary/10" : "border-border hover:border-primary/40 hover:text-primary"}`}
                  >
                    {a >= 1000 ? `${a / 1000}k` : a}
                  </button>
                ))}
              </div>
            </div>

            {/* Stop Loss */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Stop Loss</label>
              <Input
                type="number"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="Optional"
                className="font-mono text-sm h-9 bg-background/60 border-red-500/20 focus:border-red-500/50"
              />
            </div>

            {/* Take Profit */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Take Profit</label>
              <Input
                type="number"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder="Optional"
                className="font-mono text-sm h-9 bg-background/60 border-green-500/20 focus:border-green-500/50"
              />
            </div>

            <Button
              onClick={handleOpen}
              disabled={createTrade.isPending}
              className={`w-full h-12 font-bold text-base ${direction === "buy" ? "bg-green-500 hover:bg-green-600" : "bg-red-500 hover:bg-red-600"} text-white mt-1`}
            >
              {createTrade.isPending ? "Processing…" : `${direction === "buy" ? "Buy" : "Sell"} ${symbol}`}
            </Button>
          </motion.div>
        </div>

        {/* Bottom panel */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="glass-card rounded-2xl p-5">
          {/* Tab header */}
          <div className="flex items-center gap-1 mb-4 border-b border-border/50 pb-3">
            <button
              onClick={() => setActiveTab("positions")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${activeTab === "positions" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
            >
              <Layers className="w-4 h-4" />
              Open Positions
              {openTrades && openTrades.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary/20 text-primary text-xs font-bold">{openTrades.length}</span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("history")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${activeTab === "history" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
            >
              <History className="w-4 h-4" />
              Trade History
              {closedTrades.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-xs font-bold">{closedTrades.length}</span>
              )}
            </button>
          </div>

          {/* Open Positions */}
          {activeTab === "positions" && (
            openTrades && openTrades.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border/50">
                      <TableHead>Symbol</TableHead>
                      <TableHead>Dir</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Amount (KES)</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead className="text-red-400">Stop Loss</TableHead>
                      <TableHead className="text-green-400">Take Profit</TableHead>
                      <TableHead className="text-right">Float P/L</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openTrades.map((trade) => {
                      const cp = prices?.find((p) => p.symbol === trade.symbol);
                      const entryP = n(trade.entryPrice);
                      const tradeAmt = n(trade.amount);

                      // Compute live floating P/L from current market price
                      let floatPL: number | null = null;
                      if (cp && entryP > 0 && tradeAmt > 0) {
                        const currentP = trade.direction === "buy" ? n(cp.bid) : n(cp.ask);
                        if (trade.direction === "buy") {
                          floatPL = tradeAmt * ((currentP - entryP) / entryP);
                        } else {
                          floatPL = tradeAmt * ((entryP - currentP) / entryP);
                        }
                      } else if (trade.profitLoss != null) {
                        floatPL = n(trade.profitLoss);
                      }

                      return (
                        <TableRow key={trade.id} className="border-border/30">
                          <TableCell className="font-bold text-sm" style={{ color: SYMBOL_COLORS[trade.symbol] }}>{trade.symbol}</TableCell>
                          <TableCell>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${trade.direction === "buy" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}>
                              {(trade.direction ?? "buy").toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-sm text-muted-foreground">
                            {trade.lotSize != null ? n(trade.lotSize).toFixed(2) : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-sm">{tradeAmt.toLocaleString()} KES</TableCell>
                          <TableCell className="font-mono text-sm">{fmt(trade.entryPrice, dp(trade.symbol))}</TableCell>
                          <TableCell className="font-mono text-sm text-red-400">
                            {trade.stopLoss != null ? fmt(trade.stopLoss, dp(trade.symbol)) : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-sm text-green-400">
                            {trade.takeProfit != null ? fmt(trade.takeProfit, dp(trade.symbol)) : "—"}
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold text-sm">
                            {floatPL != null ? (
                              <span className={floatPL >= 0 ? "text-green-500" : "text-red-500"}>
                                {floatPL >= 0 ? "+" : ""}{fmtKes(floatPL)} KES
                              </span>
                            ) : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleClose(trade.id)}
                              disabled={closeTrade.isPending}
                              className="h-7 text-xs gap-1 border-border hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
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

          {/* Trade History */}
          {activeTab === "history" && (
            closedTrades.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border/50">
                      <TableHead>Date</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Dir</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Amount (KES)</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead>Close</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">P/L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {closedTrades.map((trade) => {
                      const pl = trade.profitLoss != null ? n(trade.profitLoss) : null;
                      return (
                        <TableRow key={trade.id} className="border-border/30">
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {format(new Date(trade.closedAt ?? trade.createdAt), "MMM d, HH:mm")}
                          </TableCell>
                          <TableCell className="font-bold text-sm" style={{ color: SYMBOL_COLORS[trade.symbol] }}>{trade.symbol}</TableCell>
                          <TableCell>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${trade.direction === "buy" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}>
                              {(trade.direction ?? "buy").toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-sm text-muted-foreground">
                            {trade.lotSize != null ? n(trade.lotSize).toFixed(2) : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-sm">{n(trade.amount).toLocaleString()} KES</TableCell>
                          <TableCell className="font-mono text-sm">{fmt(trade.entryPrice, dp(trade.symbol))}</TableCell>
                          <TableCell className="font-mono text-sm">{trade.closePrice != null ? fmt(trade.closePrice, dp(trade.symbol)) : "—"}</TableCell>
                          <TableCell>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground capitalize">{trade.status}</span>
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold text-sm">
                            {pl != null ? (
                              <span className={pl >= 0 ? "text-green-500" : "text-red-500"}>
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
