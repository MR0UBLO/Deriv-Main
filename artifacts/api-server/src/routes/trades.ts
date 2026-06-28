import { Router } from "express";
import { db, tradesTable, walletsTable, usersTable, followersTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middlewares/auth.js";
import { getCurrentPrice, simulateProfitLoss, SYMBOLS } from "../lib/market.js";
import { logger } from "../lib/logger.js";
import { sql } from "drizzle-orm";

const router = Router();

function formatTrade(trade: Record<string, unknown>, userName?: string) {
  return {
    id: trade.id,
    userId: trade.userId,
    symbol: trade.symbol,
    direction: trade.direction,
    amount: Number(trade.amount),
    lotSize: trade.lotSize != null ? Number(trade.lotSize) : null,
    entryPrice: Number(trade.entryPrice),
    closePrice: trade.closePrice != null ? Number(trade.closePrice) : null,
    stopLoss: trade.stopLoss != null ? Number(trade.stopLoss) : null,
    takeProfit: trade.takeProfit != null ? Number(trade.takeProfit) : null,
    profitLoss: trade.profitLoss != null ? Number(trade.profitLoss) : null,
    profitLossPercent: trade.profitLossPercent != null ? Number(trade.profitLossPercent) : null,
    status: trade.status,
    isCopied: trade.isCopied,
    copiedFromUserId: trade.copiedFromUserId ?? null,
    createdAt: (trade.createdAt as Date).toISOString(),
    closedAt: trade.closedAt ? (trade.closedAt as Date).toISOString() : null,
    userName: userName ?? null,
  };
}

// GET /api/trades
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const trades = await db.select().from(tradesTable).where(eq(tradesTable.userId, req.userId!)).orderBy(desc(tradesTable.createdAt)).limit(100);
    res.json(trades.map((t) => formatTrade(t as unknown as Record<string, unknown>)));
  } catch (err) {
    logger.error({ err }, "Get trades error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/trades/open
router.get("/open", requireAuth, async (req: AuthRequest, res) => {
  try {
    const trades = await db.select().from(tradesTable).where(and(eq(tradesTable.userId, req.userId!), eq(tradesTable.status, "open"))).orderBy(desc(tradesTable.createdAt));

    // Compute floating P/L for each open trade using current market price
    const formattedTrades = trades.map((t) => {
      const formatted = formatTrade(t as unknown as Record<string, unknown>);
      try {
        const price = getCurrentPrice(t.symbol);
        const entryPrice = Number(t.entryPrice);
        const amount = Number(t.amount);
        let floatPL: number;
        if (t.direction === "buy") {
          floatPL = amount * ((price.bid - entryPrice) / entryPrice);
        } else {
          floatPL = amount * ((entryPrice - price.ask) / entryPrice);
        }
        formatted.profitLoss = parseFloat(floatPL.toFixed(4));
        formatted.profitLossPercent = parseFloat(((floatPL / amount) * 100).toFixed(4));
      } catch {
        // keep null if price not available
      }
      return formatted;
    });

    res.json(formattedTrades);
  } catch (err) {
    logger.error({ err }, "Get open trades error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/trades
router.post("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { symbol, direction, amount, lotSize, stopLoss, takeProfit } = req.body;
    if (!symbol || !direction || !amount) {
      res.status(400).json({ error: "symbol, direction, and amount are required" });
      return;
    }
    if (!SYMBOLS.includes(symbol)) {
      res.status(400).json({ error: "Invalid symbol" });
      return;
    }
    if (!["buy", "sell"].includes(direction)) {
      res.status(400).json({ error: "direction must be 'buy' or 'sell'" });
      return;
    }
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) {
      res.status(400).json({ error: "Invalid amount" });
      return;
    }
    if (amt < 100) {
      res.status(400).json({ error: "Minimum trade amount is 100 KES" });
      return;
    }

    // Validate optional fields
    const slNum = stopLoss != null ? Number(stopLoss) : null;
    const tpNum = takeProfit != null ? Number(takeProfit) : null;
    const lotSizeNum = lotSize != null ? Number(lotSize) : null;

    if (slNum !== null && isNaN(slNum)) {
      res.status(400).json({ error: "Invalid stop loss value" });
      return;
    }
    if (tpNum !== null && isNaN(tpNum)) {
      res.status(400).json({ error: "Invalid take profit value" });
      return;
    }

    // Check wallet balance
    const [wallet] = await db.select().from(walletsTable).where(eq(walletsTable.userId, req.userId!)).limit(1);
    if (!wallet || Number(wallet.balance) < amt) {
      res.status(400).json({ error: "Insufficient balance. Please deposit funds first." });
      return;
    }

    const price = getCurrentPrice(symbol);
    const entryPrice = direction === "buy" ? price.ask : price.bid;

    // Validate SL/TP logic
    if (slNum !== null) {
      if (direction === "buy" && slNum >= entryPrice) {
        res.status(400).json({ error: "Stop loss must be below entry price for a Buy trade" });
        return;
      }
      if (direction === "sell" && slNum <= entryPrice) {
        res.status(400).json({ error: "Stop loss must be above entry price for a Sell trade" });
        return;
      }
    }
    if (tpNum !== null) {
      if (direction === "buy" && tpNum <= entryPrice) {
        res.status(400).json({ error: "Take profit must be above entry price for a Buy trade" });
        return;
      }
      if (direction === "sell" && tpNum >= entryPrice) {
        res.status(400).json({ error: "Take profit must be below entry price for a Sell trade" });
        return;
      }
    }

    // Deduct from wallet
    await db.update(walletsTable).set({ balance: sql`${walletsTable.balance} - ${amt}` }).where(eq(walletsTable.userId, req.userId!));

    const [trade] = await db.insert(tradesTable).values({
      userId: req.userId!,
      symbol,
      direction,
      amount: String(amt),
      lotSize: lotSizeNum != null ? String(lotSizeNum) : null,
      entryPrice: String(entryPrice),
      stopLoss: slNum != null ? String(slNum) : null,
      takeProfit: tpNum != null ? String(tpNum) : null,
      status: "open",
      isCopied: false,
    }).returning();

    // Auto-copy to followers
    const followers = await db.select().from(followersTable).where(eq(followersTable.traderId, req.userId!));
    for (const follower of followers) {
      const followerWallet = await db.select().from(walletsTable).where(eq(walletsTable.userId, follower.followerId)).limit(1);
      if (followerWallet[0] && Number(followerWallet[0].balance) >= amt) {
        await db.update(walletsTable).set({ balance: sql`${walletsTable.balance} - ${amt}` }).where(eq(walletsTable.userId, follower.followerId));
        await db.insert(tradesTable).values({
          userId: follower.followerId,
          symbol,
          direction,
          amount: String(amt),
          lotSize: lotSizeNum != null ? String(lotSizeNum) : null,
          entryPrice: String(entryPrice),
          stopLoss: slNum != null ? String(slNum) : null,
          takeProfit: tpNum != null ? String(tpNum) : null,
          status: "open",
          isCopied: true,
          copiedFromUserId: req.userId!,
        });
      }
    }

    res.status(201).json(formatTrade(trade as unknown as Record<string, unknown>));
  } catch (err) {
    logger.error({ err }, "Create trade error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/trades/:id/close
router.post("/:id/close", requireAuth, async (req: AuthRequest, res) => {
  try {
    const tradeId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (isNaN(tradeId)) {
      res.status(400).json({ error: "Invalid trade ID" });
      return;
    }

    const [trade] = await db.select().from(tradesTable).where(and(eq(tradesTable.id, tradeId), eq(tradesTable.userId, req.userId!))).limit(1);

    if (!trade) {
      res.status(404).json({ error: "Trade not found" });
      return;
    }
    if (trade.status !== "open") {
      res.status(400).json({ error: "Trade is already closed" });
      return;
    }

    const price = getCurrentPrice(trade.symbol);
    const closePrice = trade.direction === "buy" ? price.bid : price.ask;
    const entryPrice = Number(trade.entryPrice);
    const amt = Number(trade.amount);

    // Calculate actual P/L based on price movement
    let pl: number;
    if (trade.direction === "buy") {
      pl = amt * ((closePrice - entryPrice) / entryPrice);
    } else {
      pl = amt * ((entryPrice - closePrice) / entryPrice);
    }
    const plPercent = (pl / amt) * 100;
    const payout = amt + pl;

    // Update trade
    const [updated] = await db.update(tradesTable).set({
      status: "closed",
      closePrice: String(closePrice),
      profitLoss: String(parseFloat(pl.toFixed(4))),
      profitLossPercent: String(parseFloat(plPercent.toFixed(4))),
      closedAt: new Date(),
    }).where(eq(tradesTable.id, tradeId)).returning();

    // Credit wallet (return capital + P/L)
    const safePayout = Math.max(0, payout); // never go below 0
    await db.update(walletsTable).set({
      balance: sql`${walletsTable.balance} + ${safePayout}`,
      totalProfit: sql`${walletsTable.totalProfit} + ${pl}`,
    }).where(eq(walletsTable.userId, req.userId!));

    res.json(formatTrade(updated as unknown as Record<string, unknown>));
  } catch (err) {
    logger.error({ err }, "Close trade error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
