import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpFromLine, Phone, Banknote, Clock, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useGetWallet } from "@workspace/api-client-react";

export default function Withdraw() {
  const { toast } = useToast();
  const { data: wallet } = useGetWallet();
  const [phone, setPhone] = useState("254");
  const [amount, setAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!phone.startsWith("254") || phone.length < 12) {
      toast({ title: "Invalid phone", description: "Format: 254XXXXXXXXX", variant: "destructive" });
      return;
    }
    if (isNaN(num) || num < 500) {
      toast({ title: "Invalid amount", description: "Minimum withdrawal is 500 KES", variant: "destructive" });
      return;
    }
    if (wallet && num > wallet.balance) {
      toast({ title: "Insufficient balance", description: "You don't have enough funds.", variant: "destructive" });
      return;
    }
    setSubmitted(true);
  };

  return (
    <div className="p-6 space-y-8 max-w-4xl mx-auto">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <ArrowUpFromLine className="w-7 h-7 text-primary" /> Withdraw
        </h1>
        <p className="text-muted-foreground mt-1">Withdraw your balance to M-PESA.</p>
      </motion.div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="md:col-span-2 glass-card rounded-2xl p-6">
          {submitted ? (
            <div className="text-center py-8 space-y-4">
              <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8 text-green-500" />
              </div>
              <h2 className="text-xl font-bold">Withdrawal Requested</h2>
              <p className="text-muted-foreground text-sm max-w-xs mx-auto">
                Your withdrawal of <strong>{Number(amount).toLocaleString()} KES</strong> to{" "}
                <strong>{phone}</strong> is being processed. Funds arrive within 24 hours.
              </p>
              <Button onClick={() => { setSubmitted(false); setAmount(""); }} variant="outline" className="mt-4">
                New Withdrawal
              </Button>
            </div>
          ) : (
            <>
              <h2 className="font-bold text-lg mb-5">Withdrawal Request</h2>
              <form onSubmit={handleWithdraw} className="space-y-5">
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-2"><Phone className="w-3.5 h-3.5" />M-PESA Phone Number</Label>
                  <Input
                    placeholder="254712345678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-11 bg-background font-mono"
                  />
                  <p className="text-xs text-muted-foreground">Format: 254XXXXXXXXX</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-2"><Banknote className="w-3.5 h-3.5" />Amount (KES)</Label>
                  <Input
                    type="number"
                    placeholder="Minimum 500"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-11 bg-background font-mono text-lg"
                  />
                  <div className="flex gap-2 mt-2">
                    {[500, 1000, 2000, 5000].map((a) => (
                      <button
                        type="button"
                        key={a}
                        onClick={() => setAmount(String(a))}
                        className="px-3 py-1 text-xs rounded-lg border border-border hover:border-primary/40 hover:text-primary transition-colors"
                      >
                        {a.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>
                <Button type="submit" className="w-full h-12 bg-primary hover:bg-primary/90 text-white font-semibold text-base">
                  Request Withdrawal
                </Button>
              </form>
            </>
          )}
        </motion.div>

        <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="space-y-4">
          <div className="glass-card rounded-2xl p-5">
            <p className="text-xs text-muted-foreground mb-1">Available Balance</p>
            <p className="text-3xl font-bold font-mono">
              {wallet ? wallet.balance.toLocaleString() : "—"} <span className="text-lg text-muted-foreground">KES</span>
            </p>
          </div>
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-sm">Withdrawal Info</h3>
            {[
              { icon: Clock, label: "Processing time", value: "Up to 24 hours" },
              { icon: Banknote, label: "Minimum amount", value: "500 KES" },
              { icon: Phone, label: "Method", value: "M-PESA only" },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-2 text-sm">
                <Icon className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">{label}:</span>
                <span className="font-medium">{value}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
