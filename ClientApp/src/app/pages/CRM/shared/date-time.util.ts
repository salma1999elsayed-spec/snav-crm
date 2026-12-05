/**
 * A date picked in one control and a time in another, as one moment (local time). The meeting
 * dialogs have a Start Date and a separate Time; the date alone was saved, so a meeting set for
 * 4:11 PM was stored, and shown on the timeline, at 12:00 AM.
 */
export function joinDateAndTime(date: Date | string | null | undefined, time: Date | string | null | undefined): Date | null {
  if (!date) { return null; }
  const day = new Date(date);
  if (isNaN(day.getTime())) { return null; }
  const at = time ? new Date(time) : null;
  if (at && !isNaN(at.getTime())) {
    day.setHours(at.getHours(), at.getMinutes(), 0, 0);
  }
  return day;
}
