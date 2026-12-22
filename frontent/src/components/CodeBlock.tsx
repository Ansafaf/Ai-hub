import hljs from "highlight.js/lib/common";
import "highlight.js/styles/github-dark.css";
import CopyButton from "./CopyButton";
export default function CodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  const html = hljs.getLanguage(language)
    ? hljs.highlight(code, { language }).value
    : hljs.highlightAuto(code).value;
  return (
    <div className="bg-[#0d1117] rounded-xl text-white text-sm my-4">
      <div className="flex items-center justify-between pl-4 bg-white/10">
        {language || "Code"}
        <CopyButton text={code} label="Copy code" />
      </div>
      <pre className="p-4 overflow-x-auto">
        <code dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  );
}
