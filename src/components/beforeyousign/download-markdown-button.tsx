"use client";

import { Download } from "lucide-react";

export function DownloadMarkdownButton({
  label,
  downloadFileName,
  buildMarkdown,
}: {
  label: string;
  downloadFileName: string;
  buildMarkdown: () => string;
}) {
  const handleDownload = () => {
    const markdown = buildMarkdown();
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = downloadFileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button type="button"
      onClick={handleDownload} title={label} aria-label={label}
      className="bys-primary-action flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold"
    >
      <Download className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
