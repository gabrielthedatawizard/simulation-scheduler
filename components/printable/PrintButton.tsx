"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print-hide h-9 cursor-pointer rounded-[9px] bg-foreground px-4 text-[13px] font-medium text-background hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none">
      Print timetable
    </button>
  );
}
