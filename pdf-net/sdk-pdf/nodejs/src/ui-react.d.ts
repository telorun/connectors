/**
 * The host module every page supplies, as `ui-react` documents it for the
 * `ui_react-1` ABI (its docs/component-abi.md). It has no npm package, so a
 * component library carries the declaration it is checked against.
 */
declare module "@telorun/ui-react" {
  /** Where the page is, in the application's own address space. */
  export interface HostLocation {
    readonly path: string;
    readonly search: string;
    readonly hash: string;
  }

  /** What the host gives every component it renders. */
  export interface Host {
    readonly location: HostLocation;
    navigate(to: string, options?: { replace?: boolean }): void;
    href(to: string): string;
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
    notifyChanged(basePath: string): void;
    onChanged(basePath: string, listener: () => void): () => void;
    toast(options: {
      text: string;
      tone?: "info" | "success" | "warning" | "danger";
      link?: { to: string; label: string };
    }): { dismiss(): void };
    holdUnsaved(discard?: () => void): () => void;
  }

  export function useHost(): Host;
}
