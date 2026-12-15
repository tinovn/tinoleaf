// Panel switcher for Topbar.left: shown only when `_schema` lists at least two panels the signed-in user may
// open. Choosing another panel performs a full page load (`window.location.assign`) so the browser loads the target
// panel's HTML shell, `data-boot`, brand tokens and fresh query cache.
import { TopbarPicker } from "../tino-ui";
import { useText } from "../i18n";
import type { PanelLink } from "../schema";

export interface PanelSwitcherProps {
  panels: readonly PanelLink[] | undefined;
  currentId: string;
  /** Override for tests; defaults to full-page navigation via `window.location.assign`. */
  onNavigate?: (path: string) => void;
}

function isSafePanelPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}

function assignLocation(path: string): void {
  window.location.assign(path);
}

export function PanelSwitcher({ panels, currentId, onNavigate = assignLocation }: PanelSwitcherProps) {
  const t = useText();
  if (!panels || panels.length < 2) return null;

  const current = panels.find((panel) => panel.current) ?? panels.find((panel) => panel.id === currentId) ?? panels[0]!;

  return (
    <TopbarPicker
      label={t.panelSwitcherLabel}
      icon="layers"
      title={current.name}
      note={current.path}
      value={current.id}
      options={panels.map((panel) => ({
        value: panel.id,
        label: panel.name,
        note: panel.path,
      }))}
      onChange={(nextId) => {
        const target = panels.find((panel) => panel.id === nextId);
        if (!target || target.id === current.id || !isSafePanelPath(target.path)) return;
        onNavigate(target.path);
      }}
    />
  );
}
