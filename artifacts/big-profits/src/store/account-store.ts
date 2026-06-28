import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AccountMode = "real" | "demo";

export interface DemoTrade {
  id: number;
  symbol: string;
  direction: "buy" | "sell";
  amount: number;
  lotSize: number;
  entryPrice: number;
  closePrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  profitLoss: number | null;
  status: "open" | "closed";
  createdAt: string;
  closedAt: string | null;
}

const DEMO_INITIAL_BALANCE = 10000;

interface AccountStore {
  mode: AccountMode;
  setMode: (mode: AccountMode) => void;
  demoBalance: number;
  demoTrades: DemoTrade[];
  _nextDemoId: number;
  refreshDemoBalance: () => void;
  openDemoTrade: (trade: Omit<DemoTrade, "id" | "createdAt" | "closedAt" | "closePrice" | "profitLoss" | "status">) => DemoTrade | null;
  closeDemoTrade: (id: number, closePrice: number) => DemoTrade | null;
  updateDemoTradePL: (id: number, pl: number) => void;
}

export const useAccountStore = create<AccountStore>()(
  persist(
    (set, get) => ({
      mode: "real",
      setMode: (mode) => set({ mode }),
      demoBalance: DEMO_INITIAL_BALANCE,
      demoTrades: [],
      _nextDemoId: 1,
      refreshDemoBalance: () => {
        const openTrades = get().demoTrades.filter((t) => t.status === "open");
        for (const t of openTrades) {
          set((s) => ({ demoBalance: s.demoBalance + t.amount }));
        }
        set({
          demoBalance: DEMO_INITIAL_BALANCE,
          demoTrades: get().demoTrades.map((t) =>
            t.status === "open" ? { ...t, status: "closed" as const, closedAt: new Date().toISOString(), profitLoss: 0 } : t
          ),
        });
      },
      openDemoTrade: (tradeData) => {
        const state = get();
        if (state.demoBalance < tradeData.amount) return null;
        const trade: DemoTrade = {
          ...tradeData,
          id: state._nextDemoId,
          status: "open",
          closePrice: null,
          profitLoss: null,
          createdAt: new Date().toISOString(),
          closedAt: null,
        };
        set((s) => ({
          demoBalance: s.demoBalance - tradeData.amount,
          demoTrades: [trade, ...s.demoTrades],
          _nextDemoId: s._nextDemoId + 1,
        }));
        return trade;
      },
      closeDemoTrade: (id, closePrice) => {
        const state = get();
        const trade = state.demoTrades.find((t) => t.id === id && t.status === "open");
        if (!trade) return null;
        let pl: number;
        if (trade.direction === "buy") {
          pl = trade.amount * ((closePrice - trade.entryPrice) / trade.entryPrice);
        } else {
          pl = trade.amount * ((trade.entryPrice - closePrice) / trade.entryPrice);
        }
        const payout = Math.max(0, trade.amount + pl);
        const updated: DemoTrade = {
          ...trade,
          status: "closed",
          closePrice,
          profitLoss: parseFloat(pl.toFixed(4)),
          closedAt: new Date().toISOString(),
        };
        set((s) => ({
          demoBalance: s.demoBalance + payout,
          demoTrades: s.demoTrades.map((t) => (t.id === id ? updated : t)),
        }));
        return updated;
      },
      updateDemoTradePL: (id, pl) => {
        set((s) => ({
          demoTrades: s.demoTrades.map((t) => (t.id === id && t.status === "open" ? { ...t, profitLoss: pl } : t)),
        }));
      },
    }),
    { name: "th-account-store" }
  )
);
