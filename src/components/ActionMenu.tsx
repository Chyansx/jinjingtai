import { useId, useRef, useState } from "react";
import { DotsThree } from "@phosphor-icons/react";
import { IconButton } from "./Controls";

export function ActionMenu({
  name,
  label,
  items,
}: {
  name: "project" | "record";
  label: string;
  items: { label: string; perform: () => void; className?: string }[];
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className={name + "-actions"}>
      <IconButton
        className={`icon-button ${name}-actions-trigger`}
        label={label}
        popoverTarget={id}
        aria-expanded={open}
        aria-controls={id}
      >
        <DotsThree />
      </IconButton>
      <div
        id={id}
        ref={menu}
        className={name + "-menu"}
        popover="auto"
        onToggle={(event) => setOpen(event.newState === "open")}
      >
        {items.map((item) => (
          <button
            key={item.label}
            className={item.className}
            onClick={() => {
              menu.current?.hidePopover();
              item.perform();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
