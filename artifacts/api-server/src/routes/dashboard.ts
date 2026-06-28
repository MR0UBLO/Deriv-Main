import { Router } from "express";
import { db, walletsTable, tradesTable } from "@workspace/db";
import { eq, and, count, gt } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middlewares/auth.js";
import { logger } from "../lib/logger.js";

const router = Router();

// GET /api/dashboard/summary
router.get("/summary", requireAuth, async (req: AuthRequest, res) => {
  try {
    const [wallet] = await db.select().from(walletsTable).where(eq(walletsTable.userId, req.userId!)).limit(1);
    const trades = await db.select().from(tradesTable).where(eq(tradesTable.userId, req.userId!));

    const openTrades = trades.filter((t) => t.status === "open").length;
    const closedTrades = trades.filter((t) => t.status === "closed");
    const totalTrades = closedTrades.length;
    const winningTrades = closedTrades.filter((t) => Number(t.profitLoss) > 0).length;
    const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

    res.json({
      balance: wallet ? Number(wallet.balance) : 0,
      totalProfit: wallet ? Number(wallet.totalProfit) : 0,
      openTrades,
      winRate: Math.round(winRate * 10) / 10,
      totalTrades,
      totalDeposited: wallet ? Number(wallet.totalDeposited) : 0,
    });
  } catch (err) {
    logger.error({ err }, "Dashboard summary error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
