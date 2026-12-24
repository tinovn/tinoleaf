// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
import { useLabels } from "../context/tino-ui-provider";
import type { DuoIconName } from "../icons/duo-icon";
import { IconTile } from "./tile";
import { cx, type Hue } from "./utils";

export type FlowKind = "trigger" | "wait" | "action" | "split" | "end";

type FlowLabelKey = "flowWhen" | "flowWait" | "flowDo" | "flowIf" | "flowEnd";

const FLOW_META: Record<FlowKind, { labelKey: FlowLabelKey; hue: Hue }> = {
  trigger: { labelKey: "flowWhen", hue: "green" },
  wait: { labelKey: "flowWait", hue: "amber" },
  action: { labelKey: "flowDo", hue: "blue" },
  split: { labelKey: "flowIf", hue: "violet" },
  end: { labelKey: "flowEnd", hue: "slate" },
};

export interface FlowStep {
  kind: FlowKind;
  icon: DuoIconName;
  title: string;
  sub?: string;
  stat?: string;
}

export interface FlowProps {
  steps: FlowStep[];
  className?: string;
}

/** Luồng tự động hoá hoặc chính sách cảnh báo theo trình tự dọc. */
export function Flow({ steps, className }: FlowProps) {
  const labels = useLabels();
  return (
    <ol className={cx("flex flex-col", className)}>
      {steps.map((s, i) => {
        const meta = FLOW_META[s.kind];
        return (
          <li key={i} className="grid grid-cols-[42px_minmax(0,1fr)] gap-x-3.5">
            <span className="flex flex-col items-center">
              <IconTile icon={s.icon} hue={meta.hue} size={42} />
              {i < steps.length - 1 && (
                <i aria-hidden="true" className="my-1 min-h-[18px] w-0.5 flex-1 rounded-full bg-line-2" />
              )}
            </span>
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1 pt-0.5 pb-[18px]">
              <span className="min-w-0 flex-[1_1_220px]">
                <small className="block text-[11.5px] font-[650] tracking-[.04em] text-ink-3 uppercase">
                  {labels[meta.labelKey]}
                </small>
                <b className="mt-px block text-[14.5px] font-[650]">{s.title}</b>
                {s.sub && <span className="mt-0.5 block text-[13px] text-ink-2">{s.sub}</span>}
              </span>
              {s.stat && (
                <span className="shrink-0 rounded-full bg-panel-2 px-2.5 py-1 text-[12.5px] font-semibold tabular-nums ring-1 ring-line ring-inset">
                  {s.stat}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
