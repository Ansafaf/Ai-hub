import type { LucideIcon } from "lucide-react";
export default function SuggestionCard({
  icon: Icon,
  title,
  color,
  choose,
}: {
  icon: LucideIcon;
  title: string;
  color: string;
  choose: (s: string) => void;
}) {
  return (
    <button
      onClick={() => choose(title)}
      className="flex flex-col items-start gap-3 rounded-2xl border border-line p-3 sm:p-4 text-left text-[13px] sm:text-sm hover:-translate-y-0.5"
    >
      <Icon color={color} />
      {title}
    </button>
  );
}
