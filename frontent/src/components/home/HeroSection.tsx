import { ArrowDown, Activity } from "lucide-react";
import { Link } from "react-router-dom";
export default function HeroSection() {
  return (
    <section className="hero relative isolate overflow-hidden text-center px-5 py-16 lg:py-20">
      <svg
        className="absolute inset-0 w-full h-full -z-10"
        viewBox="0 0 1440 440"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="wave">
            <stop stopColor="#9574ff" />
            <stop offset=".36" stopColor="#976aff" stopOpacity="0" />
            <stop offset=".64" stopColor="#8271ff" stopOpacity="0" />
            <stop offset="1" stopColor="#648bff" />
          </linearGradient>
        </defs>
        {Array.from({ length: 34 }, (_, i) => (
          <path
            key={i}
            d={`M-40 ${90 + i * 7} C230 ${420 - i * 9} 260 ${180 + i * 8} 720 320 S1210 ${-60 + i * 15} 1480 ${245 - i * 5}`}
            fill="none"
            stroke="url(#wave)"
            opacity=".32"
            strokeWidth=".8"
          />
        ))}
      </svg>
      <div className="intro">
        <h1 className="text-[clamp(2.5rem,5.1vw,4.75rem)] font-semibold tracking-[-.055em] leading-[1.06]">
          Your favourite AI tools,
          <br />
          <span>in one place.</span>
        </h1>
        <p className="max-w-xl mx-auto text-muted mt-6 text-base sm:text-lg text-balance">
          Chat with AI assistants, catch up on the news and watch videos
          without leaving AI Hub.
        </p>
        <div className="flex justify-center flex-wrap gap-3 mt-8">
          <a href="#tools" className="primary">
            Explore services <ArrowDown size={16} />
          </a>
          <Link to="/server-status" className="secondary">
            <Activity size={16} />
            Check Server Status
          </Link>
        </div>
      </div>
    </section>
  );
}
