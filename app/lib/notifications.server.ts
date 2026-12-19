/**
 * Cadence's email Notifications. A route calls one function per event, after
 * its last save, with the ids of what it saved. The call returns at once and
 * never throws: the email is built and sent in the background.
 *
 * To add an event: write `notifications/<event>.server.tsx` on top of
 * `notifyInBackground` and export its function here.
 */
export { notifyComment } from "./notifications/comment.server";
export { notifyClaim } from "./notifications/claim.server";
export { waitForNotifications } from "./notifications/delivery.server";
export { notifyPurchase } from "./notifications/purchase.server";
export { notifyTeamLicence } from "./notifications/team-licence.server";
export { notifyRefundRequest } from "./notifications/refund-request.server";
