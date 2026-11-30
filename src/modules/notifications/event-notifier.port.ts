export type PushMessage = {
  title: string;
  body: string;
  data?: Record<string, string>;
};

/**
 * Event notifications (push) to a user: credential reviewed, booking created,
 * booking status changed. Implementations must never throw into the caller's
 * business flow; failures are logged.
 */
export abstract class EventNotifier {
  abstract notifyUser(userId: string, message: PushMessage): Promise<void>;
}
