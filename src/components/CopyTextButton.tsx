import { CopySimple, Check } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

/** Feedback belongs to the mounted action. Period changes unmount old receipts. */
export function CopyTextButton({
  label,
  hint,
  build,
  disabled,
}: {
  label: string;
  hint: string;
  build: () => string;
  disabled?: boolean;
}) {
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">(
    "idle",
  );
  useEffect(() => {
    if (state !== "done") return;
    const timer = window.setTimeout(() => setState("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  async function copy() {
    setState("pending");
    try {
      await navigator.clipboard.writeText(build());
      setState("done");
    } catch {
      setState("error");
    }
  }
  return (
    <button
      type="button"
      className="text-button copy-text"
      title={hint}
      aria-label={label}
      disabled={disabled || state === "pending"}
      onClick={copy}
    >
      {state === "done" ? (
        <Check aria-hidden="true" />
      ) : (
        <CopySimple aria-hidden="true" />
      )}
      <span aria-live="polite">
        {state === "done"
          ? "已复制"
          : state === "error"
            ? "复制失败，重试"
            : state === "pending"
              ? "正在复制…"
              : label}
      </span>
    </button>
  );
}
