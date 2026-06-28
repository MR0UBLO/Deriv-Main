import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { TrendingUp, Loader2, Mail, ShieldCheck } from "lucide-react";

export default function VerifyOtp() {
  const [, setLocation] = useLocation();
  const { setAuth } = useAuth();
  const { toast } = useToast();

  const params = new URLSearchParams(window.location.search);
  const userId = params.get("userId");
  const email = params.get("email") || "";

  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(params.get("devOtp") || null);
  const [emailSent] = useState(params.get("emailSent") !== "false");
  const [isPending, setIsPending] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (!userId) setLocation("/login");
  }, [userId]);

  const onVerify = async () => {
    if (otp.length !== 6) {
      toast({ title: "Invalid code", description: "Enter the 6-digit code.", variant: "destructive" });
      return;
    }
    setIsPending(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: Number(userId), otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Verification failed", description: data.error || "Invalid or expired code.", variant: "destructive" });
        return;
      }
      setAuth(data.token, data.user);
      setLocation("/dashboard");
    } catch {
      toast({ title: "Network error", description: "Please try again.", variant: "destructive" });
    } finally {
      setIsPending(false);
    }
  };

  const onResend = async () => {
    setIsResending(true);
    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: Number(userId) }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to resend", description: data.error, variant: "destructive" });
        return;
      }
      if (data.devOtp) {
        setDevOtp(data.devOtp);
        toast({ title: "New code generated", description: "Use the code shown below." });
      } else {
        toast({ title: "Code resent", description: "A new code has been sent to your email." });
      }
    } catch {
      toast({ title: "Network error", variant: "destructive" });
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex items-center gap-2.5 justify-center">
          <div className="w-7 h-7 rounded bg-primary flex items-center justify-center">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold tracking-tight">TradersHub</span>
        </div>

        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <Mail className="w-7 h-7 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Verify your email</h1>
          {email && emailSent && (
            <p className="text-sm text-muted-foreground">
              We sent a 6-digit code to{" "}
              <span className="text-foreground font-medium">{email}</span>
            </p>
          )}
          {!emailSent && (
            <p className="text-sm text-muted-foreground">
              Enter the code below to verify your account.
            </p>
          )}
        </div>

        {/* On-screen OTP when email is not configured */}
        {devOtp && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-primary justify-center">
              <ShieldCheck className="w-4 h-4" />
              Your verification code
            </div>
            <p className="text-3xl font-bold font-mono tracking-[0.3em] text-center text-foreground py-1">
              {devOtp}
            </p>
            <p className="text-xs text-muted-foreground text-center">
              Copy this code and paste it below
            </p>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-sm font-medium">Verification code</Label>
            <Input
              placeholder="000000"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              className="h-14 bg-card border-border text-center text-2xl font-bold font-mono tracking-widest"
            />
          </div>
          <Button
            className="w-full h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
            onClick={onVerify}
            disabled={isPending || otp.length !== 6}
          >
            {isPending ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Verifying...</>
            ) : (
              "Verify & Continue"
            )}
          </Button>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          Didn't receive the code?{" "}
          <button
            onClick={onResend}
            disabled={isResending}
            className="text-primary hover:underline font-medium disabled:opacity-50"
          >
            {isResending ? "Sending..." : "Get a new code"}
          </button>
        </p>
      </div>
    </div>
  );
}
