/** What the editor uses of `@sdk-pdf/react`: the vendor's own names and types. */
export type PdfSdk = Pick<
  typeof import("@sdk-pdf/react"),
  | "CONTENT_POLICY_PRESET"
  | "PdfProviders"
  | "Viewport"
  | "useDocumentRevision"
  | "useDocumentRevisionGetter"
  | "useDocumentSaving"
  | "useInteractionTool"
  | "useLoadPdf"
  | "useSetInteractionMode"
  | "useUndoRedo"
  | "useViewportAutoFitScale"
>;
