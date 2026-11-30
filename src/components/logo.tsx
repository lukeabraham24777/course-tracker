export default function Logo({ light = false, className = "" }: { light?: boolean; className?: string }) {
  return (
    <div className={`flex items-center gap-2 font-black tracking-tight ${light ? "text-white" : "text-[#500000]"} ${className}`}>
      <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0">
        <rect width="32" height="32" rx="7" fill={light ? "#fff" : "#500000"} />
        <path d="M9 22 16 8l7 14h-3.2L16 14l-3.8 8z" fill={light ? "#500000" : "#fff"} />
      </svg>
      <span className="text-xl">Course Tracker</span>
    </div>
  );
}
