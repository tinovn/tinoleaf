// A node of a type this renderer does not know (sent by a newer server): a grey box, a console warning, and the
// rest of the page keeps working (http-contract.md §1).
import { useEffect } from "react";
import { useText } from "../i18n";

export function UnsupportedNode({ type, where }: { type: string; where: string }) {
  const t = useText();
  useEffect(() => {
    console.warn(`Tinoleaf: unsupported ${where} type "${type}" skipped`);
  }, [type, where]);
  return (
    <div className="rounded-card border border-dashed border-line bg-panel-2 px-4 py-3 text-[13px] text-ink-3">
      {t.unsupported(type)}
    </div>
  );
}
