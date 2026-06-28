import { useGetDeposits, getGetDepositsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect, useRef } from "react";
import { format } from "date-fns";
import { Loader2, CheckCircle2, XCircle, Clock, Smartphone, RefreshCw } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

type DepositState = "idle" | "pending" | "completed" | "failed";

const QUICK_AMOUNTS = [100, 500, 1000, 2500, 5000, 10000];

export default function Deposits() {
  const { data: deposits, isLoading, refetch: refetchDeposits } = useGetDeposits();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { token } = useAuth();

  const [phone, setPhone] = useState("254");
  const [amount, setAmount] = useState("");
  const [isSending, setIsSending] = useState(false);

  // Post-initiation state
  const [depositState, setDepositState] = useState<DepositState>("idle");
  const [checkoutRequestId, setCheckoutRequestId] = useState<string | null>(null);
  const [pendingAmount, setPendingAmount] = useState(0);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [isSimulation, setIsSimulation] = useState(false);

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  };

  useEffect(() => () => stopPolling(), []);

  const startPolling = (cid: string) => {
    stopPolling();
    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/mpesa/status/${cid}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();

        if (data.status === "completed") {
          stopPolling();
          setDepositState("completed");
          setReceipt(data.mpesaReceiptNumber || null);
          queryClient.invalidateQueries({ queryKey: getGetDepositsQueryKey() });
          refetchDeposits();
          toast({ title: "Payment confirmed!", description: `KES ${data.amount?.toLocaleString()} added to your wallet.` });
        } else if (data.status === "failed") {
          stopPolling();
          setDepositState("failed");
          toast({ title: "Payment failed", description: "The M-PESA transaction was cancelled or failed.", variant: "destructive" });
        }
      } catch {
        // silently retry
      }
    }, 3000);
  };

  const handlePhoneChange = (val: string) => {
    const digits = val.replace(/\D/g, "");
    if (!digits.startsWith("254")) {
      setPhone("254" + digits.replace(/^254/, ""));
    } else {
      setPhone(digits);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);

    if (isNaN(numAmount) || numAmount < 10) {
      toast({ title: "Invalid amount", description: "Minimum deposit is KES 10", variant: "destructive" });
      return;
    }
    if (phone.length < 12) {
      toast({ title: "Invalid phone", description: "Enter a valid Safaricom number (e.g. 0712345678)", variant: "destructive" });
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch("/api/mpesa/stkpush", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone, amount: numAmount }),
      });
      const data = await res.json();

      if (!res.ok) {
        toast({ title: "Deposit failed", description: data.error || "Please try again.", variant: "destructive" });
        return;
      }

      setPendingAmount(numAmount);
      setCheckoutRequestId(data.checkoutRequestId);
      setIsSimulation(data.simulation === true);

      if (data.simulation) {
        // Simulation — already completed
        setDepositState("completed");
        setReceipt(null);
        queryClient.invalidateQueries({ queryKey: getGetDepositsQueryKey() });
        refetchDeposits();
        toast({ title: "Deposit credited!", description: data.message });
      } else {
        // Real STK Push — start polling
        setDepositState("pending");
        startPolling(data.checkoutRequestId);
        toast({ title: "Check your phone!", description: data.message });
      }

      setAmount("");
    } catch {
      toast({ title: "Network error", description: "Please check your connection and try again.", variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleReset = () => {
    stopPolling();
    setDepositState("idle");
    setCheckoutRequestId(null);
    setReceipt(null);
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Deposit</h1>
        <p className="text-muted-foreground mt-1">Fund your trading wallet via M-PESA STK Push.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Deposit form / status card */}
        <div className="lg:col-span-2">
          <Card className="border-border">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center">
                  <span className="text-green-500 font-bold text-sm">M</span>
                </div>
                <div>
                  <CardTitle className="text-base">M-PESA Deposit</CardTitle>
                  <CardDescription className="text-xs">Instant STK Push to your phone</CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {/* ── IDLE: show form ── */}
              {depositState === "idle" && (
                <form onSubmit={handleDeposit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-sm">Safaricom Phone Number</Label>
                    <Input
                      placeholder="0712 345 678"
                      value={phone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      maxLength={13}
                      className="h-11 bg-card border-border font-mono"
                    />
                    <p className="text-xs text-muted-foreground">Starts with 07 or 254 — Safaricom only</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm">Amount (KES)</Label>
                    <Input
                      type="number"
                      placeholder="1000"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      min={10}
                      className="h-11 bg-card border-border font-mono text-lg"
                    />
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {QUICK_AMOUNTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setAmount(String(q))}
                          className={`text-xs py-1.5 rounded border transition-colors ${
                            amount === String(q)
                              ? "border-green-500 bg-green-500/10 text-green-500 font-semibold"
                              : "border-border bg-card text-muted-foreground hover:border-green-500/50 hover:text-foreground"
                          }`}
                        >
                          {q.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-11 bg-green-600 hover:bg-green-700 text-white font-semibold"
                    disabled={isSending}
                  >
                    {isSending ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Sending request...</>
                    ) : (
                      "Pay with M-PESA"
                    )}
                  </Button>
                </form>
              )}

              {/* ── PENDING: waiting for PIN ── */}
              {depositState === "pending" && (
                <div className="text-center space-y-5 py-4">
                  <div className="w-16 h-16 rounded-full bg-yellow-500/10 border-2 border-yellow-500/30 flex items-center justify-center mx-auto">
                    <Smartphone className="w-7 h-7 text-yellow-500 animate-pulse" />
                  </div>
                  <div>
                    <p className="font-semibold text-base">Check your phone</p>
                    <p className="text-muted-foreground text-sm mt-1">
                      An M-PESA prompt has been sent to <span className="text-foreground font-mono font-medium">{phone}</span>
                    </p>
                  </div>
                  <div className="bg-card border border-border rounded-lg p-4 text-left space-y-2">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Amount to pay</p>
                    <p className="text-2xl font-bold font-mono">KES {pendingAmount.toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground justify-center">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Waiting for payment confirmation...
                  </div>
                  <button
                    onClick={handleReset}
                    className="text-xs text-muted-foreground hover:text-foreground underline"
                  >
                    Cancel and try again
                  </button>
                </div>
              )}

              {/* ── COMPLETED ── */}
              {depositState === "completed" && (
                <div className="text-center space-y-5 py-4">
                  <div className="w-16 h-16 rounded-full bg-green-500/10 border-2 border-green-500/30 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8 text-green-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-base text-green-500">Payment confirmed!</p>
                    <p className="text-muted-foreground text-sm mt-1">
                      KES <span className="font-bold text-foreground">{pendingAmount.toLocaleString()}</span> has been added to your wallet.
                    </p>
                  </div>
                  {receipt && (
                    <div className="bg-card border border-border rounded-lg p-3">
                      <p className="text-xs text-muted-foreground">M-PESA Receipt</p>
                      <p className="font-mono font-bold text-sm mt-0.5">{receipt}</p>
                    </div>
                  )}
                  {isSimulation && (
                    <p className="text-xs text-muted-foreground bg-muted/30 rounded px-3 py-2">
                      Simulation mode — real M-PESA not charged
                    </p>
                  )}
                  <Button onClick={handleReset} variant="outline" className="w-full">
                    Make another deposit
                  </Button>
                </div>
              )}

              {/* ── FAILED ── */}
              {depositState === "failed" && (
                <div className="text-center space-y-5 py-4">
                  <div className="w-16 h-16 rounded-full bg-red-500/10 border-2 border-red-500/30 flex items-center justify-center mx-auto">
                    <XCircle className="w-8 h-8 text-red-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-base text-red-500">Payment failed</p>
                    <p className="text-muted-foreground text-sm mt-1">
                      The transaction was cancelled or timed out. Please try again.
                    </p>
                  </div>
                  <Button onClick={handleReset} variant="outline" className="w-full">
                    Try again
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Deposit history */}
        <div className="lg:col-span-3">
          <Card className="border-border">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Deposit History</CardTitle>
                <button
                  onClick={() => refetchDeposits()}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  title="Refresh"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="pl-6 text-xs">Date</TableHead>
                    <TableHead className="text-xs">Amount</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="pr-6 text-xs">Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-muted-foreground text-sm">
                        <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : deposits && deposits.length > 0 ? (
                    deposits.map((dep) => (
                      <TableRow key={dep.id} className="border-border">
                        <TableCell className="pl-6 text-muted-foreground text-xs">
                          {format(new Date(dep.createdAt), "MMM d, yy HH:mm")}
                        </TableCell>
                        <TableCell className="font-mono font-bold text-sm">
                          {Number(dep.amount).toLocaleString()} <span className="text-muted-foreground font-normal text-xs">KES</span>
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                            dep.status === "completed"
                              ? "bg-green-500/10 text-green-500"
                              : dep.status === "failed"
                              ? "bg-red-500/10 text-red-500"
                              : "bg-yellow-500/10 text-yellow-500"
                          }`}>
                            {dep.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                            {dep.status === "failed" && <XCircle className="w-3 h-3" />}
                            {dep.status === "pending" && <Clock className="w-3 h-3" />}
                            {dep.status}
                          </span>
                        </TableCell>
                        <TableCell className="pr-6 font-mono text-xs text-muted-foreground">
                          {dep.mpesaReceiptNumber || "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-12 text-muted-foreground text-sm">
                        No deposits yet. Make your first deposit above.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
