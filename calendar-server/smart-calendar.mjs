// Keep calendar purpose independent of provider credentials and the legacy
// selected[] contract. Only a deliberate purpose change can reclassify a
// previously designated family calendar into the ordinary appointment feed.
export const calendarProviders = ['google', 'microsoft', 'icloud'];
const unique = list => [...new Set(list)];
const knownIds = account => new Set((account?.calendars || []).map(calendar => calendar.id));
export function familyCalendarIds(account) {
  const known = knownIds(account);
  return unique((Array.isArray(account?.familyCalendarIds) ? account.familyCalendarIds : []).filter(id => known.has(id)));
}
export function selectedCalendars(account, purpose = 'standard') {
  const family = new Set(familyCalendarIds(account));
  const selected = new Set(Array.isArray(account?.selected) ? account.selected : []);
  return (account?.calendars || []).filter(calendar => selected.has(calendar.id) && (purpose === 'family' ? family.has(calendar.id) : !family.has(calendar.id)));
}
export function validateCalendarSelection(account, body) {
  const known = knownIds(account);
  const validate = (value, label) => {
    if (!Array.isArray(value) || value.length > 250 || value.some(id => typeof id !== 'string' || !known.has(id))) throw new Error('Invalid ' + label);
    return unique(value);
  };
  const selected = validate(body?.selected, 'calendar selection');
  // Older apps send only selected: keep stored family roles, including ones
  // temporarily deselected, rather than silently promoting them to standard.
  const familyIds = Object.prototype.hasOwnProperty.call(body || {}, 'familyCalendarIds')
    ? validate(body.familyCalendarIds, 'family calendar selection')
    : familyCalendarIds(account);
  return { selected, familyCalendarIds: familyIds };
}
export function connectionSelection(previous, calendars) {
  const known = new Set(calendars.map(calendar => calendar.id));
  // New accounts require explicit opt-in. Reconnecting keeps decisions for IDs
  // which still exist; newly discovered calendars stay unselected.
  return {
    selected: unique((previous?.selected || []).filter(id => known.has(id))),
    familyCalendarIds: familyCalendarIds(previous).filter(id => known.has(id))
  };
}
export function calendarSnapshot(accounts) {
  return calendarProviders.filter(p => accounts[p]).map(provider => {
    const account = accounts[provider];
    return { provider, account, signature: JSON.stringify([account.selected || [], familyCalendarIds(account), (account.calendars || []).map(c => [c.id,c.name])]) };
  });
}
export function sameCalendarSnapshot(snapshot, accounts) {
  const next = calendarSnapshot(accounts);
  return snapshot.length === next.length && snapshot.every((old, i) => old.provider === next[i].provider && old.account === next[i].account && old.signature === next[i].signature);
}
export function plainCalendarText(value, limit = 2000) {
  if (typeof value !== 'string') return '';
  // Calendar bodies may be HTML. This is a text feed, not HTML; never render
  // it as markup. Bound input and remove markup/control characters.
  return value.slice(0, 16000).replace(/<br\s*\/?\s*>|<\/p>|<\/div>/gi, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, limit);
}
function trackingShape(value, labeled, carrier) {
  const number = value.trim().toUpperCase().replace(/[ -]/g, '');
  if (/^TBA\d{10,16}$/.test(number)) return { trackingNumber: number, carrierHint: 'Amazon Logistics' };
  if (/^[CD]\d{14}$/.test(number)&&/^OnTrac$/i.test(carrier)) return { trackingNumber: number, carrierHint: 'OnTrac' };
  if (/^1Z[A-Z0-9]{16}$/.test(number)) return { trackingNumber: number, carrierHint: 'UPS' };
  if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(number)) return { trackingNumber: number, carrierHint: carrier || '' };
  // Numeric tracking formats overlap across carriers. Do not guess status or
  // carrier; keep these as candidates for a future tracking integration.
  if (/^\d{12,22}$/.test(number) || ((labeled || carrier) && /^\d{10,11}$/.test(number))) {
    return { trackingNumber: number, carrierHint: carrier || '' };
  }
  return null;
}
export function trackingCandidates(description) {
  const lines = plainCalendarText(description).split(/\r?\n/);
  const rawCarrier = lines.map(line => line.match(/^\s*carrier\s*:\s*(UPS|USPS|FedEx|DHL|Canada Post|OnTrac|Amazon Logistics|Amazon)\s*$/i)).find(Boolean)?.[1] || '';
  const carrier = /^amazon/i.test(rawCarrier)?'Amazon Logistics':rawCarrier;
  const candidates = new Map();
  for (const line of lines) {
    const labeled = line.match(/^\s*tracking(?:\s*(?:number|code|#))?\s*:\s*(.+)$/i);
    if (/^\s*carrier\s*:/i.test(line)) continue;
    // Accept a bare number, one per line, or a comma/semicolon separated list.
    // Do not mine arbitrary prose, URLs, dates, or phone numbers for numbers.
    for (const part of (labeled?.[1] || line).split(/[,;]/)) {
      const candidate = trackingShape(part, Boolean(labeled), carrier);
      if (candidate) candidates.set(candidate.trackingNumber, candidate);
      if (candidates.size >= 20) return [...candidates.values()];
    }
  }
  return [...candidates.values()];
}
export function familyFeed(events) {
  const messages = [], packages = new Map();
  for (const event of events) {
    // A tracking-only calendar title is just as valid as a description.
    // Keep line boundaries so arbitrary event prose still cannot become a tracking number.
    const tracking = trackingCandidates([event.title, event.description].filter(value => typeof value === "string").join("\n"));
    for (const item of tracking) {
      if (!packages.has(item.trackingNumber) && packages.size < 250) packages.set(item.trackingNumber, {...item, source: event.source, calendar: event.calendar});
    }
    // Tracking-only entries are not household messages. More event types can
    // be added to this separate feed without changing normal calendar clients.
    if (!tracking.length && (event.title || event.description)) messages.push(event);
  }
  return { messages, trackingCandidates: [...packages.values()] };
}
