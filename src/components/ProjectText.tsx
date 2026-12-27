import { useId, useLayoutEffect, useRef, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";

/** Keep the original text selectable, searchable and available to assistive
 * technology. Only an actual line overflow warrants a disclosure. */
export function ProjectText({
  kind,
  text,
}: {
  kind: "name" | "overview";
  text: string;
}) {
  const block = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const id = useId();
  const heading = kind === "name";
  const Element = heading ? "h2" : "p";
  useLayoutEffect(() => {
    const content = block.current?.firstElementChild;
    if (!content || expanded) return;
    const measure = () =>
      setOverflows(content.scrollHeight > content.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <div
      ref={block}
      className={
        heading ? "project-name" : "project-overview project-description"
      }
      onFocus={(event) => {
        if (event.target === event.currentTarget && overflows)
          setExpanded(true);
      }}
    >
      <Element id={id} className={expanded ? undefined : "project-clamp"}>
        {text}
      </Element>
      {overflows && (
        <button
          className="text-button project-disclosure"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {heading
            ? expanded
              ? "收起名称"
              : "查看全名"
            : expanded
              ? "收起说明"
              : "展开说明"}
          <CaretDown aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
