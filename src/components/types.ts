export interface SectionRow {
  term: string;
  crn: string;
  subject: string;
  course: string;
  section: string;
  title: string;
  creditHours: string | null;
  instructorJson: string | null;
  meetingsJson: string | null;
  attributes: string | null;
  instructionType: string | null;
  scheduleType: string | null;
  campus: string | null;
  partOfTerm: string | null;
  isOpen: boolean;
  seatsAvailable: number | null;
  seatsCapacity: number | null;
  seatsTaken: number | null;
  waitlist: number | null;
  updatedAt: string;
  lastOpenedAt: string | null;
  lastClosedAt: string | null;
}
export interface Tracked {
  term: string;
  crn: string;
  createdAt: string;
  section: SectionRow;
}
export interface TermInfo {
  code: string;
  desc: string;
}
