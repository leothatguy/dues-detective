/** The header shows initials even when WorkOS only has an email address. */
export function accountLabel(name: string, email: string) {
  const display = name.trim();
  const hasName = !!display && display !== email;
  const words = hasName ? display.split(/\s+/) : [email.split("@")[0]];
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  const initials = ends.map((word) => Array.from(word.normalize())[0]).join("").toUpperCase();
  return { label: hasName ? display : "Account", initials: initials || "?" };
}
