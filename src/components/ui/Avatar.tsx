import { cn } from "@/lib/cn";

/**
 * §2 avatar: the user's image, or an initial in a circle when none is set.
 */
export function Avatar({
  src,
  name,
  className,
}: {
  src: string | null;
  name: string;
  className?: string;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-raised text-sm font-semibold text-fg",
        className,
      )}
    >
      {src ? (
        // A data URL (local mode) or a signed URL (cloud mode).
        <img src={src} alt={`${name}'s avatar`} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>{initial}</span>
      )}
    </span>
  );
}
