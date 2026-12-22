import type { ReactNode } from "react";
import { CodeXml, Lightbulb, Feather, Brain } from "lucide-react";
import Logo from "./Logo";
import SuggestionCard from "./SuggestionCard";
export default function WelcomeScreen({
  children,
  choose,
}: {
  children: ReactNode;
  choose: (s: string) => void;
}) {
  return (
    <div className="flex-1 overflow-auto flex flex-col px-4">
      <div className="mx-auto my-auto w-full max-w-[800px] py-5 sm:pb-[10vh]">
        <div className="flex flex-col items-center gap-5 mb-8">
          <Logo size={54} />
          <h1 className="text-center text-[clamp(1.65rem,4vw,2.45rem)] font-medium tracking-tight">
            How can I help you today?
          </h1>
        </div>
        {children}
        <div className="grid grid-cols-2 min-[1000px]:grid-cols-4 gap-3 mt-6">
          <SuggestionCard
            choose={choose}
            icon={CodeXml}
            title="Help me write code"
            color="#79abf5"
          />
          <SuggestionCard
            choose={choose}
            icon={Lightbulb}
            title="Explain a concept"
            color="#e9b55f"
          />
          <SuggestionCard
            choose={choose}
            icon={Feather}
            title="Improve my writing"
            color="#68bf9e"
          />
          <SuggestionCard
            choose={choose}
            icon={Brain}
            title="Brainstorm ideas"
            color="#b49aef"
          />
        </div>
      </div>
    </div>
  );
}
