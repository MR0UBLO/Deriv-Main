import { useGetTopTraders, useFollowTrader, useUnfollowTrader, getGetTopTradersQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users, UserPlus, UserMinus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function CopyTrading() {
  const { data: traders, isLoading } = useGetTopTraders();
  const followTrader = useFollowTrader();
  const unfollowTrader = useUnfollowTrader();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleFollow = (traderId: number) => {
    followTrader.mutate({ data: { traderId } }, {
      onSuccess: () => {
        toast({ title: "Following trader successfully" });
        queryClient.invalidateQueries({ queryKey: getGetTopTradersQueryKey() });
      },
      onError: (err: any) => {
        toast({ title: "Failed to follow", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleUnfollow = (traderId: number) => {
    unfollowTrader.mutate({ data: { traderId } }, {
      onSuccess: () => {
        toast({ title: "Unfollowed trader successfully" });
        queryClient.invalidateQueries({ queryKey: getGetTopTradersQueryKey() });
      },
      onError: (err: any) => {
        toast({ title: "Failed to unfollow", description: err.message, variant: "destructive" });
      }
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Users className="h-8 w-8 text-primary" /> Copy Trading
        </h1>
        <p className="text-muted-foreground">Follow top traders to automatically mirror their trades.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {isLoading ? (
          <div className="col-span-full text-center py-8 text-muted-foreground">Loading top traders...</div>
        ) : traders && traders.length > 0 ? (
          traders.map((trader) => (
            <Card key={trader.id} className={`border ${trader.isFollowing ? 'border-primary shadow-sm shadow-primary/20' : 'border-border'}`}>
              <CardHeader className="pb-4">
                <CardTitle className="flex justify-between items-start">
                  <span className="text-xl">{trader.name}</span>
                  {trader.isFollowing && <span className="text-xs bg-primary/20 text-primary px-2 py-1 rounded-full uppercase tracking-wider font-bold">Following</span>}
                </CardTitle>
                <CardDescription>{trader.followers} Followers</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">Total Profit</div>
                    <div className="font-mono font-bold text-green-500">+{trader.totalProfit.toLocaleString()} KES</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">Win Rate</div>
                    <div className="font-mono font-bold">{trader.winRate.toFixed(1)}%</div>
                  </div>
                </div>
                
                {trader.isFollowing ? (
                  <Button 
                    variant="outline" 
                    className="w-full" 
                    onClick={() => handleUnfollow(trader.id)}
                    disabled={unfollowTrader.isPending}
                  >
                    <UserMinus className="h-4 w-4 mr-2" /> Unfollow
                  </Button>
                ) : (
                  <Button 
                    className="w-full" 
                    onClick={() => handleFollow(trader.id)}
                    disabled={followTrader.isPending}
                  >
                    <UserPlus className="h-4 w-4 mr-2" /> Copy Trades
                  </Button>
                )}
              </CardContent>
            </Card>
          ))
        ) : (
          <div className="col-span-full text-center py-8 text-muted-foreground">No traders available to copy.</div>
        )}
      </div>
    </div>
  );
}