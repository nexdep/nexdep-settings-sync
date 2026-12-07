import type { FluentMessageId } from "../../../typings/i10n";

/**
 * A failure with a message meant for the user. The UI localizes `messageId`;
 * any other error type is reported as an unexpected error.
 */
export class SyncError extends Error {
  constructor(
    readonly messageId: FluentMessageId,
    readonly args?: Record<string, unknown>,
  ) {
    super(messageId);
    this.name = "SyncError";
  }
}
