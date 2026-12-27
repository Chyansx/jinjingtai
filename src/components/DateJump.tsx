import { CalendarBlank } from "@phosphor-icons/react";
import { isValidDay } from "../day-state";

export function DateJump({
  label,
  caption,
  value,
  maximum,
  jump,
}: {
  label: string;
  caption: React.ReactNode;
  value: string;
  maximum: string;
  jump: (value: string) => void;
}) {
  return (
    <label className="date-picker" title={label}>
      <CalendarBlank size={17} aria-hidden="true" />
      <span className="day-date" aria-live="polite">
        {caption}
      </span>
      <input
        type="date"
        aria-label={label}
        value={value}
        max={maximum}
        onChange={(event) => {
          const target = event.currentTarget.value;
          if (isValidDay(target, maximum)) jump(target);
        }}
        onKeyDown={(event) => {
          if (
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.nativeEvent.isComposing
          )
            return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!event.repeat) event.currentTarget.showPicker();
          }
        }}
      />
    </label>
  );
}
