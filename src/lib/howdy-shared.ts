/** Browser-safe Howdy types and parsers. */
export interface Instructor {
  NAME: string;
  MORE: number | string;
  HAS_CV?: string;
}

export interface Meeting {
  SSRMEET_SUN_DAY?: string | null;
  SSRMEET_MON_DAY?: string | null;
  SSRMEET_TUE_DAY?: string | null;
  SSRMEET_WED_DAY?: string | null;
  SSRMEET_THU_DAY?: string | null;
  SSRMEET_FRI_DAY?: string | null;
  SSRMEET_SAT_DAY?: string | null;
  SSRMEET_BEGIN_TIME?: string | null;
  SSRMEET_END_TIME?: string | null;
  SSRMEET_START_DATE?: string | null;
  SSRMEET_END_DATE?: string | null;
  SSRMEET_BLDG_CODE?: string | null;
  SSRMEET_ROOM_CODE?: string | null;
  SSRMEET_MTYP_CODE?: string | null;
}


export function parseInstructors(json: string | null | undefined): Instructor[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function parseMeetings(json: string | null | undefined): Meeting[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function instructorNames(json: string | null | undefined): string {
  const list = parseInstructors(json);
  return list.length ? list.map((i) => i.NAME.replace(/\s*\(P\)\s*$/, "")).join(", ") : "Not assigned";
}
