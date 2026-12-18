"use client";

import { Menu } from "@base-ui/react/menu";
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
    <Menu.Item
      onClick={handleDownload}
      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-primary data-highlighted:bg-accent"
    >
      <Download className="h-4 w-4" aria-hidden />
      {label}
    </Menu.Item>
  );
}
