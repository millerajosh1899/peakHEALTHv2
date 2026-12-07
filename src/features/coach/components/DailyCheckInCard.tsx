import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { CoachMessage } from "@/lib/sync/apiTypes";

/**
 * §5 Phase 5: the top card — the newest `kind: "daily"` message.
 *
 * A daily message is the server's automatic morning check-in. It is plain text,
 * so it is rendered as text with its whitespace kept, never as markdown.
 */
export function DailyCheckInCard({ message }: { message: CoachMessage }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Daily check-in</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="whitespace-pre-wrap text-sm">{message.answer ?? message.question}</p>
      </CardContent>
    </Card>
  );
}
