import prisma from "./prisma";
import { scanTerm } from "./poller";

/** Make sure a section row exists, importing the term on demand if it was never scanned. */
export async function ensureSection(term: string, crn: string) {
  let s = await prisma.section.findUnique({ where: { term_crn: { term, crn } } });
  if (s) return s;
  const status = await prisma.pollerStatus.findUnique({ where: { term } });
  if (!status?.lastSuccessAt) {
    try {
      await scanTerm(term, { notify: false });
    } catch (e) {
      console.warn(`[sections] on-demand import of ${term} failed:`, (e as Error).message);
      throw e;
    }
    s = await prisma.section.findUnique({ where: { term_crn: { term, crn } } });
  }
  return s;
}
