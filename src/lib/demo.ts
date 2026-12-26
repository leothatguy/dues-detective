const KEY = "dues-detective-demo-token";

/** The random token that ties a visitor to their private demo copy. It never leaves this browser except to open that copy. */
export function demoToken(): string {
  let token = localStorage.getItem(KEY);
  if (!token) {
    token = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
    localStorage.setItem(KEY, token);
  }
  return token;
}

/** The two-minute recorded tour of the demo and a month of collecting. */
export const TOUR = "https://drive.google.com/file/d/195mmEhojDc0FwN0VuhfA4VSL21akuj8n/view";
/** Where the repository explains the test on made-up clubs. */
export const MEASURED = "https://github.com/leothatguy/dues-detective#measured-not-only-demoed";
