"""Create a reviewable SQL supplement from unambiguous PDF cell headings.

Does not connect to the database. Usage: python recover_pdf_assignments.py input.pdf output.sql
"""
import hashlib
import re
import sys
from collections import defaultdict
from pathlib import Path

import pymupdf

LEVELS = [
    ("GENERAL", 1), ("GENERAL", 2), ("CS", 3), ("IS", 3), ("IT", 3),
    ("CS", 4), ("IT", 4), ("IS", 4), ("AI-CY", 1), ("AI-CY", 2),
    ("DIPLOMA", 5),
]


def code(value):
    return "PDF-" + hashlib.sha256(value.encode()).hexdigest()[:12].upper()


def quote(value):
    return "N'" + str(value).replace("'", "''") + "'"


doc = pymupdf.open(sys.argv[1])
if len(doc) != len(LEVELS):
    raise SystemExit("Expected the original 11-page timetable.")

candidates = defaultdict(set)
catalog = (Path(__file__).resolve().parent.parent / "database" / "Import_Timetable_Catalog.sql").read_text(encoding="utf-8-sig")
catalog_courses = re.findall(
    r"VALUES \(N'(PDF-[A-F0-9]+)', N'([^']+)', N'[^']*', N'([^']+)', (\d+), \d+, \d+\)", catalog
)
catalog_staff = set(re.findall(r"WHERE staff_code=N'(PDF-[A-F0-9]+)'", catalog))
for page, (dept, level) in zip(doc, LEVELS):
    blocks = page.get_text("blocks")
    footers = [b for b in blocks if 65 < b[1] < 550
               and re.search(r"معمل|مدرج|قاعة|الحوسبة|اللكترونيات", b[4])
               and "\n" in b[4].strip()]
    titles = [b for b in blocks if 65 < b[1] < 550 and re.search(r"[A-Za-z]{3}", b[4])
              and not re.search(r"[\u0600-\u06ff]", b[4])]
    for title in titles:
        center = (title[0] + title[2]) / 2
        below = [f for f in footers if f[0] - 3 <= center <= f[2] + 3 and f[1] > title[1]]
        if not below:
            continue
        footer = min(below, key=lambda b: b[1])
        above = [b for b in blocks if footer[0] - 3 <= b[2] <= footer[2] + 3
                 and b[1] < title[1] and re.search(r"محاضرة|سكشن", b[4])]
        if not above:
            continue
        heading = max(above, key=lambda b: b[1])[4]
        people = [p.strip() for p in " ".join(footer[4].strip().splitlines()[1:]).split(" / ") if p.strip()]
        if len(people) != 1:
            continue
        if "محاضرة" in heading:
            suffixes = ["L1"]
        elif "سكشن" in heading:
            numbers = sorted({int(n) for n in re.findall(r"[0-9٠-٩]+", heading)})
            suffixes = [f"S1-G{n}" for n in numbers if 1 <= n <= 30]
        else:
            continue
        course = code(f"{dept}|{level}|{title[4].strip()}")
        for suffix in suffixes:
            candidates[(course, suffix)].add(code(people[0]))

    # In some densely formatted cells PyMuPDF merges the room, English title
    # and Arabic instructor into one block. The heading remains separate.
    for block in blocks:
        if not 65 < block[1] < 550:
            continue
        for course, title, course_dept, course_level in catalog_courses:
            if course_dept != dept or int(course_level) != level or title not in block[4]:
                continue
            tail = block[4].split(title, 1)[1].strip()
            if not tail or "\n" in tail or " / " in tail:
                continue
            staff_code = code(tail)
            if staff_code not in catalog_staff:
                continue
            headings = [b for b in blocks if abs(b[2] - block[2]) <= 5
                        and 0 < block[1] - b[1] < 18
                        and re.search(r"محاضرة|سكشن", b[4])]
            if not headings:
                continue
            heading = max(headings, key=lambda b: b[1])[4]
            if "محاضرة" in heading:
                suffixes = ["L1"]
            else:
                numbers = sorted({int(n) for n in re.findall(r"[0-9٠-٩]+", heading)})
                suffixes = [f"S1-G{n}" for n in numbers if 1 <= n <= 30]
            for suffix in suffixes:
                candidates[(course, suffix)].add(staff_code)

rows = [(course, suffix, next(iter(people))) for (course, suffix), people in sorted(candidates.items())
        if len(people) == 1]
lines = [
    "-- Supplement from explicit PDF headings. Review before running.",
    "-- Existing instructor assignments are never overwritten.",
    "-- Only assignments for sessions supported by the current course and cohort are inserted.",
    "USE TimetableHelper;", "GO", "SET XACT_ABORT ON;", "BEGIN TRANSACTION;",
    "DECLARE @links TABLE (course_code nvarchar(50), suffix nvarchar(30), staff_code nvarchar(50));",
]
for course, suffix, staff in rows:
    lines.append(f"INSERT INTO @links VALUES ({quote(course)}, {quote(suffix)}, {quote(staff)});")
lines += [
    """INSERT INTO dbo.course_session_staff (course_code, session_id, doctor_id, session_kind)
SELECT c.code, c.code + N'-' + l.suffix, d.id,
       CASE WHEN l.suffix = N'L1' THEN N'lecture' ELSE N'section' END
FROM @links l
JOIN dbo.courses c ON c.code = l.course_code
JOIN dbo.cohorts h ON h.id = c.cohort_id
JOIN dbo.doctors d ON d.staff_code = l.staff_code
WHERE ((l.suffix = N'L1' AND c.lectures >= 1)
    OR (l.suffix LIKE N'S1-G%' AND c.sections >= 1
        AND TRY_CONVERT(int, SUBSTRING(l.suffix, 5, 10)) BETWEEN 1 AND h.group_count))
  AND NOT EXISTS (SELECT 1 FROM dbo.course_session_staff s
                  WHERE s.course_code = c.code AND s.session_id = c.code + N'-' + l.suffix);""",
    "COMMIT TRANSACTION;", "GO",
]
Path(sys.argv[2]).write_text("\n".join(lines) + "\n", encoding="utf-8-sig")
print(f"{len(rows)} unambiguous candidates; {sum(len(v) > 1 for v in candidates.values())} conflicting sessions skipped.")
