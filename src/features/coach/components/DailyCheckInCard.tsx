import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatTimeOfDay } from "@/lib/dates";
import type { ConversationItem } from "../logic/conversation";

/**
 * §5 Phase 5: a daily check-in, the server's automatic morning message.
 *
 * It is shown when the user opens one from the History drawer, and it is plain
 * text, so whitespace is kept rather than parsed as markdown.
 */
export function DailyCheckInCard({ item }: { item: ConversationItem }) {
  const date = new Date(item.createdAt);
  const time = Number.isNaN(date.getTime()) ? null : formatTimeOfDay(date);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily check-in</CardTitle>
        {time && <span className="tnum font-mono text-[11px] text-muted">{time}</span>}
      </CardHeader>
      <CardContent>
        <p className="max-w-prose whitespace-pre-wrap text-sm">
          {item.answer ?? item.question}
        </p>
      </CardContent>
    </Card>
  );
}
