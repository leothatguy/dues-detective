/**
 * The demo batch: a made-up community sports club, November 2026.
 * Every name is invented. Fees: adult 70.00, junior 35.00, concession 50.00.
 *
 * It holds the cases a real treasurer meets:
 *  - four transfers that can be matched in two different valid ways (GARCIA, LEO, NOVAK, MAYA)
 *  - twins paid by two transfers that both just say TANAKA (does not matter which is which)
 *  - two transfers with no usable reference, placed only by elimination
 *  - a short payment that fits no one unless part payments are allowed
 */
import type { Member, Transfer } from "../convex/matching";

export const demoClub = { name: "Riverside Community Sports Club", period: "November 2026" };

type Fee = "A" | "J" | "C";
const FEES: Record<Fee, number> = { A: 7000, J: 3500, C: 5000 };

const roster: [name: string, household: string, fee: Fee][] = [
  ["Diego Garcia", "Garcia (Elm Street)", "A"], ["Leo Garcia", "Garcia (Elm Street)", "J"],
  ["Maya Garcia", "Garcia (Mill Road)", "J"], ["Sofia Garcia", "Garcia (Mill Road)", "J"], ["Mateo Garcia", "Garcia (Mill Road)", "J"],
  ["Leo Novak", "Novak", "J"], ["Maya Novak", "Novak", "J"],
  ["Aiko Tanaka", "Tanaka", "J"], ["Ren Tanaka", "Tanaka", "J"],
  ["Ingrid Larsen", "Larsen", "C"], ["Omar Haddad", "Haddad", "C"],
  ["Anna Kowalski", "Kowalski", "A"], ["Piotr Kowalski", "Kowalski", "A"],
  ["Priya Patel", "Patel", "A"], ["Arjun Patel", "Patel", "J"],
  ["Linh Nguyen", "Nguyen (North)", "A"], ["Minh Nguyen", "Nguyen (South)", "A"],
  ["James Smith", "Smith", "A"], ["Emma Smith", "Smith", "A"], ["Oliver Smith", "Smith", "J"],
  ["Chidi Okafor", "Okafor", "A"], ["Ngozi Okafor", "Okafor", "J"],
  ["Hannah Müller", "Müller", "A"],
  ["Lucas Silva", "Silva", "A"], ["Beatriz Silva", "Silva", "J"],
  ["Min-jun Kim", "Kim", "A"], ["Seo-yeon Kim", "Kim", "J"],
  ["Camille Dubois", "Dubois", "A"],
  ["Marco Rossi", "Rossi", "A"], ["Giulia Rossi", "Rossi", "J"], ["Luca Rossi", "Rossi", "J"],
  ["Fatima Ali", "Ali", "A"], ["Yusuf Ali", "Ali", "J"],
  ["Marcus Johnson", "Johnson", "A"],
  ["Chloe Brown", "Brown", "A"], ["Noah Brown", "Brown", "J"],
  ["Dmitri Ivanov", "Ivanov", "A"],
  ["Noa Cohen", "Cohen", "A"], ["Eli Cohen", "Cohen", "J"],
  ["Kwame Mensah", "Mensah", "A"], ["Abena Mensah", "Mensah", "J"],
  ["Sean O'Brien", "O'Brien", "A"],
  ["Harpreet Singh", "Singh", "A"], ["Simran Singh", "Singh", "J"],
  ["Carmen Lopez", "Lopez", "A"],
  ["Emre Yilmaz", "Yilmaz", "A"], ["Elif Yilmaz", "Yilmaz", "J"],
  ["Grace Wilson", "Wilson", "A"],
  ["Wei Chen", "Chen", "A"], ["Lily Chen", "Chen", "J"],
  ["Erik Andersson", "Andersson", "A"],
  ["Julien Moreau", "Moreau", "A"], ["Léa Moreau", "Moreau", "J"],
  ["Hodan Abdi", "Abdi", "A"],
  ["Ben Taylor", "Taylor", "A"], ["Isla Taylor", "Taylor", "J"],
  ["Megan Hughes", "Hughes", "A"],
  ["Ji-woo Park", "Park", "A"], ["Da-eun Park", "Park", "J"],
  ["Lucia Fernandez", "Fernandez", "A"],
  ["Kofi Osei", "Osei", "A"], ["Ama Osei", "Osei", "J"],
  ["Jonas Schmidt", "Schmidt", "A"],
];

export const demoMembers: Member[] = roster.map(([name, household, fee], i) => ({
  id: "m" + (i + 1),
  code: "R" + String(i + 1).padStart(3, "0"),
  name,
  household,
  due: FEES[fee],
}));

const rows: [day: number, amount: number, sender: string, reference: string][] = [
  [1, 70, "NGUYEN M", "R017 DUES"],
  [1, 175, "J SMITH", "SMITH FAMILY"],
  [2, 50, "O HADDAD", "OMAR HADDAD"],
  [2, 105, "GARCIA R", "GARCIA"],
  [2, 70, "CAMILLE DUBOIS", "DUBOIS C"],
  [3, 35, "CASH DEPOSIT BRANCH 12", "LEO"],
  [3, 140, "ROSSI M", "ROSSI"],
  [3, 105, "C OKAFOR", "OKAFOR C AND N"],
  [4, 35, "NOVAK P", "NOVAK"],
  [4, 35, "S PATEL", "ARJUN PATEL JUNIOR"],
  [5, 35, "MOBILE PAYMENT", "MAYA"],
  [5, 105, "L SILVA", "R024 R025"],
  [5, 70, "KIM M J", "MIN-JUN KIM"],
  [6, 35, "KIM M J", "SEO-YEON KIM JNR"],
  [6, 35, "H TANAKA", "TANAKA"],
  [6, 105, "F ALI", "FATIMA ALI + YUSUF"],
  [7, 70, "MISS C BROWN", "R035"],
  [8, 35, "MISS C BROWN", "NOAH BROWN"],
  [8, 70, "IVANOV D", "IVANOV"],
  [9, 70, "N COHEN", "NOA COHEN"],
  [9, 40, "P PATEL", "PRIYA PATEL"],
  [10, 70, "K MENSAH", "MENSAH K"],
  [10, 35, "K MENSAH", "ABENA MENSAH"],
  [11, 70, "S OBRIEN", "SEAN OBRIEN"],
  [12, 105, "H SINGH", "R043 R044 SINGH"],
  [12, 35, "H TANAKA", "TANAKA"],
  [13, 105, "YILMAZ E", "YILMAZ"],
  [14, 50, "I LARSEN", ""],
  [14, 70, "G WILSON", "GRACE WILSON"],
  [15, 70, "W CHEN", "CHEN WEI"],
  [15, 35, "W CHEN", "LILY CHEN"],
  [16, 70, "E ANDERSSON", "R051"],
  [17, 105, "MOREAU J", "MOREAU"],
  [18, 70, "B TAYLOR", "BEN TAYLOR"],
  [19, 140, "A KOWALSKI", "MEMBERSHIP 2026"],
  [20, 70, "NGUYEN L T", "NGUYEN"],
  [21, 70, "M HUGHES", "R057 HUGHES"],
  [22, 105, "PARK J W", "PARK FAMILY"],
  [23, 70, "L FERNANDEZ", "LUCIA FERNANDEZ"],
  [24, 70, "K OSEI", "KOFI OSEI"],
  [24, 35, "K OSEI", "AMA OSEI"],
  [26, 70, "J SCHMIDT", "SCHMIDT J"],
];

export const demoTransfers: Transfer[] = rows.map(([day, amount, sender, reference], i) => ({
  id: "t" + (i + 1),
  date: `2026-11-${String(day).padStart(2, "0")}`,
  amount: amount * 100,
  sender,
  reference,
}));
