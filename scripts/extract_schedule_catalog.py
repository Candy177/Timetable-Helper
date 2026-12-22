"""Build a reviewable SQL catalog import from the supplied timetable PDF.
Requires PyMuPDF. Does not connect to or modify the database.
"""
import hashlib
import re
import sys
from pathlib import Path
import pymupdf

departments = [
    ("GENERAL", "General", "عام"), ("GENERAL", "General", "عام"),
    ("CS", "Computer Science", "علوم الحاسب"), ("IS", "Information Systems", "نظم المعلومات"),
    ("IT", "Information Technology", "تكنولوجيا المعلومات"),
    ("CS", "Computer Science", "علوم الحاسب"), ("IT", "Information Technology", "تكنولوجيا المعلومات"),
    ("IS", "Information Systems", "نظم المعلومات"),
    ("AI-CY", "AI and Cybersecurity", "الذكاء الاصطناعي والأمن السيبراني"),
    ("AI-CY", "AI and Cybersecurity", "الذكاء الاصطناعي والأمن السيبراني"),
    ("DIPLOMA", "Diploma", "الدبلومة"),
]
translations = {
    "Introduction To Computer Science": "مقدمة في علوم الحاسب", "Electronics": "الإلكترونيات",
    "Physics": "الفيزياء", "Math1": "رياضيات 1", "Math 0": "رياضيات 0",
    "Interpersonal Communication": "التواصل بين الأشخاص", "Computer Law": "قانون الحاسب",
    "General English Language": "اللغة الإنجليزية العامة", "Databases": "قواعد البيانات",
    "Object Oriented Programming": "البرمجة كائنية التوجه", "Data Communications": "اتصالات البيانات",
    "Social Context Of Computing": "السياق الاجتماعي للحوسبة", "Computer Architecture": "معمارية الحاسب",
    "Math III": "رياضيات 3", "Probability and Statistics": "الاحتمالات والإحصاء",
    "Computer Graphics Fundamentals": "أساسيات رسوم الحاسب", "Digital Signal Processing": "معالجة الإشارات الرقمية",
    "Image Processing": "معالجة الصور", "Algorithm Design and Analysis": "تصميم وتحليل الخوارزميات",
    "Software Engineering": "هندسة البرمجيات", "Neural Networks": "الشبكات العصبية",
    "Information Security": "أمن المعلومات", "Decision Support Systems": "نظم دعم القرار",
    "Geographic Information System": "نظم المعلومات الجغرافية", "Human Computer Interaction": "التفاعل بين الإنسان والحاسب",
    "Introduction To Data Science": "مقدمة في علم البيانات", "Web Programming": "برمجة الويب",
    "Network Programming": "برمجة الشبكات", "Speech Processing": "معالجة الكلام",
    "Advanced Database": "قواعد البيانات المتقدمة", "Machine Learning": "تعلم الآلة",
    "Wireless and Mobile Computing": "الحوسبة اللاسلكية والمحمولة", "Programming Language Design": "تصميم لغات البرمجة",
    "Data Mining": "تنقيب البيانات", "Network Analysis and Design": "تحليل وتصميم الشبكات",
    "Enterprise Architecture": "معمارية المؤسسات", "Information Retrieval": "استرجاع المعلومات",
    "Database Administration": "إدارة قواعد البيانات", "Digital Circuits": "الدوائر الرقمية",
    "Creative Thinking and Problem Solving": "التفكير الإبداعي وحل المشكلات",
    "Fundamentals of Programming": "أساسيات البرمجة", "Mathematics-1": "رياضيات 1",
    "Communication & Negotiation Skills": "مهارات التواصل والتفاوض", "Computer Networks": "شبكات الحاسب",
    "Database Systems": "نظم قواعد البيانات", "Logic Design": "التصميم المنطقي",
    "Data Structures and Algorithms": "هياكل البيانات والخوارزميات",
    "Introduction to Software Engineering": "مقدمة في هندسة البرمجيات",
    "Statistics & Probabilities": "الإحصاء والاحتمالات", "Data Analysis": "تحليل البيانات",
    "Programming using Python": "البرمجة باستخدام بايثون",
}
def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()[:12].upper()
def q(s):
    return "N'" + str(s).replace("'", "''") + "'"

doc = pymupdf.open(sys.argv[1])
if len(doc) != 11:
    raise SystemExit("This extractor expects the supplied 11-page timetable.")
courses, staff, rooms = {}, {}, set()
links = {}
for index, page in enumerate(doc):
    dept = departments[index][0]
    level = [1, 2, 3, 3, 3, 4, 4, 4, 1, 2, 5][index]
    blocks = page.get_text("blocks")
    footers = [b for b in blocks if 65 < b[1] < 550 and re.search(r"معمل|مدرج|قاعة|الحوسبة|اللكترونيات", b[4]) and "\n" in b[4].strip()]
    titles = [b for b in blocks if 65 < b[1] < 550 and re.search(r"[A-Za-z]{3}", b[4]) and not re.search(r"[\u0600-\u06ff]", b[4])]
    for title in titles:
        name = title[4].strip()
        center = (title[0] + title[2]) / 2
        candidates = [f for f in footers if f[0]-3 <= center <= f[2]+3 and f[1] > title[1]]
        if not candidates:
            continue
        footer_block = min(candidates, key=lambda f: f[1])
        footer = footer_block[4].strip().splitlines()
        room = footer[0].strip()
        rooms.add(room)
        kind = "section" if "معمل" in room else "lecture"
        key = (dept, level, name)
        courses.setdefault(key, set()).add(kind)
        people = []
        for person in " ".join(footer[1:]).split(" / "):
            person = person.strip()
            if person:
                staff[person] = True
                people.append(person)
        # The heading at the top right of the cell identifies the section group.
        headings = [b for b in blocks if footer_block[0]-3 <= b[2] <= footer_block[2]+3
                    and b[2] >= footer_block[2]-5 and b[1] < title[1]
                    and re.search(r"محاضرة|سكشن", b[4])]
        heading = min(headings, key=lambda b: title[1]-b[1])[4].strip() if headings else ""
        if kind == "lecture":
            suffix = "L1"
        else:
            numbers = re.findall(r"[0-9٠-٩]+", heading)
            if len(numbers) != 1:
                continue
            suffix = "S1-G" + str(int(numbers[0]))
        if len(people) == 1:
            links.setdefault((key, suffix), set()).add(people[0])

sql = ["-- Import candidates from the supplied PDF. Review names and codes before use.",
       "-- No existing rows are overwritten. Student counts and official codes need confirmation.",
       "USE TimetableHelper;", "GO", "SET XACT_ABORT ON;", "BEGIN TRANSACTION;"]
def insert(table, columns, values, key_column, key):
    sql.append(f"IF NOT EXISTS (SELECT 1 FROM dbo.{table} WHERE {key_column}={q(key)}) "
               f"INSERT INTO dbo.{table} ({columns}) VALUES ({', '.join(values)});")
for code, en, ar in sorted(set(departments)):
    insert("departments", "code,name_en,name_ar", list(map(q, (code,en,ar))), "code", code)
for name in sorted(rooms):
    code = "PDF " + name
    kind = "lab" if "معمل" in name else "hall" if "مدرج" in name else "class"
    use = "section" if kind == "lab" else "lecture"
    insert("rooms", "name,name_ar,room_type,use_for,location,capacity",
           [q(code),q(name),q(kind),q(use),q(""),"1"], "name", code)
for name in sorted(staff):
    code = "PDF-" + digest(name)
    title = "Teaching Assistant" if name.startswith(("م.", "م/", "م ")) else "Professor" if name.startswith("ا.د") else "Lecturer"
    insert("doctors", "staff_code,name_en,name_ar,email,department,max_hours,title",
           [q(code),q(name),q(name),q(code+"@example.invalid"),q("UNCONFIRMED"),"16",q(title)], "staff_code", code)
for (dept, level, name), kinds in sorted(courses.items()):
    code = "PDF-" + digest(f"{dept}|{level}|{name}")
    insert("courses", "code,name_en,name_ar,department,year_level,lectures,sections",
           [q(code),q(name),q(translations.get(name,name)),q(dept),str(level),str(int("lecture" in kinds)),str(int("section" in kinds))], "code", code)
sql += ["COMMIT TRANSACTION;", "GO",
        "-- Set actual room capacities, staff emails and departments, course codes, cohort links,",
        "-- student counts and teaching assignments before generating a timetable."]
Path(sys.argv[2]).write_text("\n".join(sql)+"\n", encoding="utf-8-sig")
assignment_sql = ["-- Run after Import_Timetable_Catalog.sql. Review extracted assignments first.",
                  "-- Ambiguous cells and multiple instructors are omitted.",
                  "USE TimetableHelper;", "GO", "SET XACT_ABORT ON;", "BEGIN TRANSACTION;",
                  "-- Link only to an existing matching cohort; leave unknown cohorts for review.",
                  "UPDATE c SET cohort_id=h.id FROM dbo.courses c JOIN dbo.cohorts h "
                  "ON h.year_level=c.year_level AND h.dept=c.department "
                  "WHERE c.code LIKE N'PDF-%' AND c.cohort_id IS NULL;"]
for ((dept, level, name), suffix), people in sorted(links.items()):
    if len(people) != 1:
        continue
    person = next(iter(people))
    course_code = "PDF-" + digest(f"{dept}|{level}|{name}")
    staff_code = "PDF-" + digest(person)
    session = course_code + "-" + suffix
    kind = "lecture" if suffix.startswith("L") else "section"
    assignment_sql.append(
        "INSERT INTO dbo.course_session_staff (course_code, session_id, doctor_id, session_kind) "
        f"SELECT c.code, {q(session)}, d.id, {q(kind)} FROM dbo.courses c CROSS JOIN dbo.doctors d "
        f"WHERE c.code={q(course_code)} AND d.staff_code={q(staff_code)} "
        f"AND NOT EXISTS (SELECT 1 FROM dbo.course_session_staff s WHERE s.course_code=c.code AND s.session_id={q(session)});")
assignment_sql += ["COMMIT TRANSACTION;", "GO"]
Path(sys.argv[2]).with_name("Import_Timetable_Assignments.sql").write_text(
    "\n".join(assignment_sql)+"\n", encoding="utf-8-sig")
print(f"Candidates: {len(courses)} courses, {len(staff)} staff, {len(rooms)} rooms")
