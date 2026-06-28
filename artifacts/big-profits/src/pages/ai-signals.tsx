import { motion } from "framer-motion";
import { Bot, TrendingUp, TrendingDown, Minus, Zap, Clock, Target } from "lucide-react";

const SIGNALS = [
  { id: 1, symbol: "XAUUSD", direction: "BUY", confidence: 87, timeframe: "1H", entry: 2847.50, target: 2875.00, stopLoss: 2830.00, reason: "Strong support at 2845 with bullish engulfing pattern. RSI oversold. Golden cross forming.", time: "2 min ago", active: true },
  { id: 2, symbol: "BTCUSD", direction: "BUY", confidence: 74, timeframe: "4H", entry: 97420, target: 102000, stopLoss: 94000, reason: "Breaking out of 3-week consolidation zone. Volume spike confirming momentum.", time: "15 min ago", active: true },
  { id: 3, symbol: "EURUSD", direction: "SELL", confidence: 68, timeframe: "1H", entry: 1.0842, target: 1.0780, stopLoss: 1.0880, reason: "Double top formation at resistance. USD strength expected after CPI data.", time: "32 min ago", active: false },
  { id: 4, symbol: "XAUUSD", direction: "HOLD", confidence: 55, timeframe: "1D", entry: 2820.00, target: 2900.00, stopLoss: 2780.00, reason: "Consolidating after rally. Wait for breakout confirmation above 2860.", time: "1 hr ago", active: false },
];

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 80 ? "#22C55E" : value >= 65 ? "#F59E0B" : "#EF4444";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
        />
      </div>
      <span className="text-xs font-bold" style={{ color }}>{value}%</span>
    </div>
  );
}

export default function AiSignals() {
  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Bot className="w-7 h-7 text-primary" /> AI Signals
        </h1>
        <p className="text-muted-foreground">Machine-learning powered trade signals updated in real-time.</p>
      </motion.div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Active Signals", value: "2", icon: Zap, color: "text-green-500" },
          { label: "Avg Confidence", value: "71%", icon: Target, color: "text-primary" },
          { label: "Win Rate (30d)", value: "63%", icon: TrendingUp, color: "text-blue-400" },
        ].map(({ label, value, icon: Icon, color }, i) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.08 }}
            className="glass-card rounded-2xl p-5 text-center"
          >
            <Icon className={`w-6 h-6 ${color} mx-auto mb-2`} />
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </motion.div>
        ))}
      </div>

      <div className="space-y-4">
        {SIGNALS.map((signal, i) => (
          <motion.div
            key={signal.id}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 + i * 0.1 }}
            className={`glass-card rounded-2xl p-6 ${signal.active ? "border-primary/20" : ""}`}
          >
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex items-center gap-3 min-w-[140px]">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs ${
                  signal.direction === "BUY" ? "bg-green-500/10 text-green-500" :
                  signal.direction === "SELL" ? "bg-red-500/10 text-red-500" :
                  "bg-yellow-500/10 text-yellow-500"
                }`}>
                  {signal.direction === "BUY" ? <TrendingUp className="w-5 h-5" /> :
                   signal.direction === "SELL" ? <TrendingDown className="w-5 h-5" /> :
                   <Minus className="w-5 h-5" />}
                </div>
                <div>
                  <p className="font-bold">{signal.symbol}</p>
                  <p className={`text-xs font-semibold ${
                    signal.direction === "BUY" ? "text-green-500" :
                    signal.direction === "SELL" ? "text-red-500" : "text-yellow-500"
                  }`}>{signal.direction}</p>
                </div>
              </div>

              <div className="flex-1 space-y-2">
                <ConfidenceBar value={signal.confidence} />
                <p className="text-sm text-muted-foreground leading-relaxed">{signal.reason}</p>
              </div>

              <div className="grid grid-cols-3 gap-4 text-xs min-w-[220px]">
                <div className="text-center">
                  <p className="text-muted-foreground mb-1">Entry</p>
                  <p className="font-mono font-bold">{signal.entry.toLocaleString()}</p>
                </div>
                <div className="text-center">
                  <p className="text-muted-foreground mb-1">Target</p>
                  <p className="font-mono font-bold text-green-500">{signal.target.toLocaleString()}</p>
                </div>
                <div className="text-center">
                  <p className="text-muted-foreground mb-1">Stop</p>
                  <p className="font-mono font-bold text-red-500">{signal.stopLoss.toLocaleString()}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{signal.time}</span>
                <span className="px-2 py-0.5 rounded-full border border-border">{signal.timeframe}</span>
                {signal.active && <span className="px-2 py-0.5 rounded-full bg-green-500/10 text-green-500 font-semibold">Live</span>}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="glass-card rounded-2xl p-5 text-center text-sm text-muted-foreground">
        <Bot className="w-8 h-8 mx-auto mb-2 text-primary/50" />
        AI signals are for educational purposes only and do not constitute financial advice.
      </div>
    </div>
  );
}
