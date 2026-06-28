import { Router } from "express";
import { db, walletsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middlewares/auth.js";
import { logger } from "../lib/logger.js";

const router = Router();

// GET /api/wallet
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const [wallet] = await db.select().from(walletsTable).where(eq(walletsTable.userId, req.userId!)).limit(1);
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found" });
      return;
    }
    res.json({
      id: wallet.id,
      userId: wallet.userId,
      balance: Number(wallet.balance),
      totalDeposited: Number(wallet.totalDeposited),
      totalProfit: Number(wallet.totalProfit),
    });
  } catch (err) {
    logger.error({ err }, "Get wallet error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
