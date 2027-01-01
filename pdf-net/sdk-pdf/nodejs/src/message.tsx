export const LOADING = "Loading the document…";

export const withStatus = (text: string, status: number | undefined) =>
  status === undefined ? text : `${text} (${status})`;

/** The editor's box holding a text in place of a document. */
export function Message({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="sdk-pdf">
      <div className="sdk-pdf-message" role="status">
        <p>{text}</p>
        {onRetry && (
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
