type Period = { _id: string; _creationTime: number; period: string; name: string };
const created = new Intl.DateTimeFormat(undefined, {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
});

// Existing groups can have several periods named “This period”, even on the
// same date. Give those copies the same distinct labels everywhere on the page.
export function periodChoices<T extends Period>(periods: T[]) {
  const title = (p: T) => p.period.trim() || p.name;
  const key = (p: T) => title(p).toLowerCase().replace(/\s+/g, " ");
  const count = new Map<string, number>();
  for (const p of periods) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
  return periods.map((p, index) => {
    const label = title(p);
    const stamped = created.format(p._creationTime);
    const duplicate = count.get(key(p))! > 1;
    const detail = duplicate ? `#${periods.length - index} · ${stamped}` : "";
    return { period: p, label, stamped, detail, option: detail ? `${label} · ${detail}` : label };
  });
}

// Remember IDs only, per tab. Opening a newly created period takes precedence
// over the last selection. Deleted or unavailable periods cannot be targeted.
export function restoredPeriod<T extends { _id: string }>(periods: T[], preference: string | null) {
  const [latest, selected] = preference?.split(":") ?? [];
  return (latest === periods[0]?._id && periods.find((p) => p._id === selected)) || periods[0];
}

const storageKey = (orgId: string) => "dues-detective:period:" + orgId;

export function selectedPeriod<T extends { _id: string }>(orgId: string, periods: T[]) {
  try {
    return restoredPeriod(periods, sessionStorage.getItem(storageKey(orgId)));
  } catch {
    return periods[0];
  }
}

export function rememberPeriod(orgId: string, latest: string, selected: string) {
  try {
    sessionStorage.setItem(storageKey(orgId), latest + ":" + selected);
  } catch {
    // Storage is optional. React still holds the current selection.
  }
}
