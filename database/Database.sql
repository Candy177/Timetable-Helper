-- UniSchedule complete setup for a NEW TimetableHelper database.
-- Includes sample data. Do not run on an existing database.
-- Run in SSMS with UTF-8 encoding or sqlcmd -f 65001 -b -i.

-- Create the database before creating any tables.
IF DB_ID(N'TimetableHelper') IS NULL
    EXEC(N'CREATE DATABASE [TimetableHelper]');
GO
USE [TimetableHelper];
GO

-- Source: 001_availability_mssql.sql
-- Create the database (only if it does not exist yet), then switch to it
IF DB_ID(N'TimetableHelper') IS NULL
    CREATE DATABASE TimetableHelper;
GO

USE TimetableHelper;
GO

SET XACT_ABORT ON;  -- any error rolls back the whole script
BEGIN TRANSACTION;

CREATE TABLE semesters (
    id   int IDENTITY(1,1) PRIMARY KEY,
    name nvarchar(100) NOT NULL UNIQUE
);

CREATE TABLE doctors (
    id         int IDENTITY(1,1) PRIMARY KEY,
    staff_code nvarchar(50)  NOT NULL UNIQUE,
    name_en    nvarchar(200) NOT NULL,
    name_ar    nvarchar(200) NOT NULL,
    email      nvarchar(254) NOT NULL UNIQUE,
    department nvarchar(100) NOT NULL,
    max_hours  int NOT NULL CHECK (max_hours BETWEEN 1 AND 40)
);

-- day: 1 = Saturday ... 6 = Thursday
CREATE TABLE time_slots (
    id         int IDENTITY(1,1) PRIMARY KEY,
    day        smallint NOT NULL CHECK (day BETWEEN 1 AND 6),
    period     smallint NOT NULL CHECK (period BETWEEN 1 AND 6),
    start_time time(0) NOT NULL,
    UNIQUE (day, period)
);

CREATE TABLE availability (
    doctor_id   int NOT NULL REFERENCES doctors (id) ON DELETE CASCADE,
    semester_id int NOT NULL REFERENCES semesters (id) ON DELETE CASCADE,
    slot_id     int NOT NULL REFERENCES time_slots (id),
    status      varchar(11) NOT NULL
                CHECK (status IN ('preferred', 'available', 'avoid', 'unavailable')),
    PRIMARY KEY (doctor_id, semester_id, slot_id)
);

CREATE TABLE doctor_preferences (
    doctor_id       int NOT NULL REFERENCES doctors (id) ON DELETE CASCADE,
    semester_id     int NOT NULL REFERENCES semesters (id) ON DELETE CASCADE,
    max_consecutive smallint NOT NULL DEFAULT 2 CHECK (max_consecutive BETWEEN 1 AND 3),
    rest            varchar(10) NOT NULL DEFAULT 'none'
                    CHECK (rest IN ('none', '30_minutes', 'one_period')),
    notes           nvarchar(max) NULL,
    PRIMARY KEY (doctor_id, semester_id)
);

-- The 36 boxes of the grid
INSERT INTO time_slots (day, period, start_time)
SELECT d.d, p.p, p.start_time
FROM (VALUES (1),(2),(3),(4),(5),(6)) AS d(d)
CROSS JOIN (VALUES (1,'08:30'), (2,'10:00'), (3,'11:30'),
                   (4,'13:00'), (5,'14:30'), (6,'16:00')) AS p(p, start_time)
ORDER BY d.d, p.p;

-- Sample data
INSERT INTO semesters (name) VALUES (N'Fall 2025');

INSERT INTO doctors (staff_code, name_en, name_ar, email, department, max_hours)
VALUES (N'FAC-4091', N'Dr. Ahmed Hassan', N'د. أحمد حسن', N'ahmed.hassan@science.edu.eg', N'CS', 16);

-- One string per day (Saturday first), one letter per period
INSERT INTO availability (doctor_id, semester_id, slot_id, status)
SELECT doc.id, sem.id, t.id,
       CASE SUBSTRING(w.letters, t.period, 1)
           WHEN 'P' THEN 'preferred'
           WHEN 'A' THEN 'available'
           WHEN 'V' THEN 'avoid'
           ELSE 'unavailable'
       END
FROM time_slots t
JOIN (VALUES (1,'AAAVVU'), (2,'PPPAAV'), (3,'AAAAVU'),
             (4,'PPAAUU'), (5,'AAVUUU'), (6,'UUUUUU')) AS w(day, letters)
    ON w.day = t.day
JOIN doctors doc ON doc.staff_code = N'FAC-4091'
JOIN semesters sem ON sem.name = N'Fall 2025';

COMMIT TRANSACTION;

GO

-- Source: 002_courses_timetables_mssql.sql
-- Run once, after 001_availability_mssql.sql, on the same database.
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

CREATE TABLE courses (
    id         int IDENTITY(1,1) PRIMARY KEY,
    code       nvarchar(50)  NOT NULL UNIQUE,
    name_en    nvarchar(200) NOT NULL,
    name_ar    nvarchar(200) NOT NULL,
    department nvarchar(100) NOT NULL,
    year_level smallint NOT NULL CHECK (year_level BETWEEN 1 AND 7)
);

-- Who teaches what, per semester. Assistants are also stored in "doctors".
CREATE TABLE course_staff (
    course_id   int NOT NULL REFERENCES courses (id),
    semester_id int NOT NULL REFERENCES semesters (id),
    doctor_id   int NOT NULL REFERENCES doctors (id),
    role        varchar(9) NOT NULL CHECK (role IN ('professor', 'assistant')),
    PRIMARY KEY (course_id, semester_id, doctor_id)
);

CREATE TABLE rooms (
    id       int IDENTITY(1,1) PRIMARY KEY,
    name     nvarchar(100) NOT NULL UNIQUE,
    capacity int NOT NULL CHECK (capacity > 0)
);

CREATE TABLE timetables (
    id           int IDENTITY(1,1) PRIMARY KEY,
    semester_id  int NOT NULL REFERENCES semesters (id),
    version      int NOT NULL CHECK (version > 0),
    completed_at datetimeoffset NOT NULL DEFAULT SYSDATETIMEOFFSET(),
    UNIQUE (semester_id, version),
    UNIQUE (id, semester_id)
);

-- One row per class in a completed timetable
CREATE TABLE timetable_entries (
    id           int IDENTITY(1,1) PRIMARY KEY,
    timetable_id int NOT NULL,
    semester_id  int NOT NULL,
    course_id    int NOT NULL,
    doctor_id    int NOT NULL,
    room_id      int NOT NULL REFERENCES rooms (id),
    slot_id      int NOT NULL REFERENCES time_slots (id),
    kind         varchar(7) NOT NULL CHECK (kind IN ('lecture', 'section')),
    group_no     smallint NULL CHECK (group_no > 0),
    CHECK ((kind = 'lecture' AND group_no IS NULL) OR (kind = 'section' AND group_no IS NOT NULL)),
    FOREIGN KEY (timetable_id, semester_id) REFERENCES timetables (id, semester_id) ON DELETE CASCADE,
    FOREIGN KEY (course_id, semester_id, doctor_id)
        REFERENCES course_staff (course_id, semester_id, doctor_id),
    UNIQUE (timetable_id, slot_id, room_id),
    UNIQUE (timetable_id, slot_id, doctor_id)
);

COMMIT TRANSACTION;

GO

-- Source: 003_app_schema_mssql.sql
-- Run once, after 001 and 002, on the same database.
-- Adds what the web app needs on top of the first two scripts:
--   doctors   : title, courses text, day off, weekly load
--   cohorts   : new table (level + department, students, section groups)
--   courses   : cohort, lectures/sections per week, staff text
--   rooms     : Arabic name, type, what it is used for, location, equipment
--   session_placements : where each session of the timetable was placed
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

ALTER TABLE doctors ADD
    title      nvarchar(50)  NOT NULL CONSTRAINT DF_doctors_title   DEFAULT N'Lecturer',
    courses    nvarchar(500) NOT NULL CONSTRAINT DF_doctors_courses DEFAULT NCHAR(8212),
    day_off    nvarchar(20)  NOT NULL CONSTRAINT DF_doctors_day_off DEFAULT NCHAR(8212),
    load_hours decimal(4,1)  NOT NULL CONSTRAINT DF_doctors_load    DEFAULT 0;

-- One department inside one level, e.g. Level 3 - CS.
CREATE TABLE cohorts (
    id          int IDENTITY(1,1) PRIMARY KEY,
    year_level  smallint     NOT NULL CHECK (year_level BETWEEN 1 AND 7),
    dept        nvarchar(100) NOT NULL,
    students    int          NOT NULL CHECK (students > 0),
    group_count smallint     NOT NULL CHECK (group_count BETWEEN 1 AND 30),
    CHECK (group_count <= students),
    UNIQUE (year_level, dept)
);

ALTER TABLE courses ADD
    cohort_id int NULL CONSTRAINT FK_courses_cohort REFERENCES cohorts (id),
    lectures  smallint NOT NULL CONSTRAINT DF_courses_lectures DEFAULT 1
                       CONSTRAINT CK_courses_lectures CHECK (lectures BETWEEN 0 AND 6),
    sections  smallint NOT NULL CONSTRAINT DF_courses_sections DEFAULT 0
                       CONSTRAINT CK_courses_sections CHECK (sections BETWEEN 0 AND 6),
    staff     nvarchar(500) NOT NULL CONSTRAINT DF_courses_staff DEFAULT NCHAR(8212);

ALTER TABLE rooms ADD
    name_ar   nvarchar(100) NOT NULL CONSTRAINT DF_rooms_name_ar  DEFAULT N'',
    room_type varchar(5)    NOT NULL CONSTRAINT DF_rooms_type     DEFAULT 'class'
                            CONSTRAINT CK_rooms_type CHECK (room_type IN ('hall', 'class', 'lab')),
    use_for   varchar(7)    NOT NULL CONSTRAINT DF_rooms_use      DEFAULT 'lecture'
                            CONSTRAINT CK_rooms_use CHECK (use_for IN ('lecture', 'section', 'both')),
    location  nvarchar(200) NOT NULL CONSTRAINT DF_rooms_location DEFAULT N'',
    tags      nvarchar(max) NULL;   -- JSON array, e.g. ["Projector","Wi-Fi"]

-- The timetable board. day_idx 0 = Saturday ... 5 = Thursday, slot_idx 0 = first period of the day.
-- session_id is made by the app, e.g. CS301-L1 (lecture) or CS301-S1-G2 (section, group 2).
CREATE TABLE session_placements (
    session_id nvarchar(60) NOT NULL PRIMARY KEY,
    day_idx    smallint NOT NULL CHECK (day_idx BETWEEN 0 AND 5),
    slot_idx   smallint NOT NULL CHECK (slot_idx BETWEEN 0 AND 5),
    room_id    int      NOT NULL REFERENCES rooms (id) ON DELETE CASCADE
);

COMMIT TRANSACTION;

GO

-- Source: 004_sample_data_mssql.sql
-- OPTIONAL sample data so the app is not empty on the first run. Run after 003.
-- Safe to run twice: every row is inserted only if it does not exist yet.
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

-- Doctors (FAC-4091 already exists from 001, it only gets the new fields)
UPDATE doctors
SET title = N'Assoc. Professor', courses = N'CS301 DB, CS405 Distr.', day_off = N'Thursday', load_hours = 12
WHERE staff_code = N'FAC-4091';

INSERT INTO doctors (staff_code, name_en, name_ar, email, department, max_hours, title, courses, day_off, load_hours)
SELECT v.staff_code, v.name_en, v.name_ar, v.email, v.department, v.max_hours, v.title, v.courses, v.day_off, v.load_hours
FROM (VALUES
    (N'FAC-4108', N'Dr. Sara Mohamed',     N'د. سارة محمد',    N'sara.mohamed@science.edu.eg',  N'AI',       14, N'Lecturer',           N'AI201 ML, AI402 Vision',  N'Tuesday',   10.0),
    (N'FAC-1002', N'Prof. Mohamed Ali',    N'أ.د. محمد علي',   N'mohamed.ali@science.edu.eg',   N'Networks', 16, N'Professor',          N'NET304, NET410, CS101',   N'Sunday',    15.5),
    (N'FAC-3312', N'Dr. Mona Zaki',        N'د. منى زكي',      N'mona.zaki@science.edu.eg',     N'Math',     16, N'Lecturer',           N'MTH202, MTH101',          N'Wednesday', 12.0),
    (N'FAC-5011', N'Dr. Tarek Omar',       N'د. طارق عمر',     N'tarek.omar@science.edu.eg',    N'SE',       16, N'Assist. Professor',  N'SE302, SE401',            N'Monday',    14.0),
    (N'FAC-7210', N'Eng. Dina Fathy',      N'م. دينا فتحي',    N'dina.fathy@science.edu.eg',    N'CS',       18, N'Teaching Assistant', N'CS301 Lab (G1-G3)',       NCHAR(8212),  12.0)
) AS v(staff_code, name_en, name_ar, email, department, max_hours, title, courses, day_off, load_hours)
WHERE NOT EXISTS (SELECT 1 FROM doctors d WHERE d.staff_code = v.staff_code);

-- Cohorts
INSERT INTO cohorts (year_level, dept, students, group_count)
SELECT v.year_level, v.dept, v.students, v.group_count
FROM (VALUES
    (1, N'CS',   220, 8),
    (2, N'SE',   140, 5),
    (2, N'Math', 195, 6),
    (3, N'CS',   180, 6),
    (3, N'IS',   110, 4),
    (4, N'AI',    85, 3)
) AS v(year_level, dept, students, group_count)
WHERE NOT EXISTS (SELECT 1 FROM cohorts c WHERE c.year_level = v.year_level AND c.dept = v.dept);

-- Courses
INSERT INTO courses (code, name_en, name_ar, department, year_level, cohort_id, lectures, sections, staff)
SELECT v.code, v.name_en, v.name_ar, c.dept, c.year_level, c.id, v.lectures, v.sections, v.staff
FROM (VALUES
    (N'CS301',   N'Database Systems',                  N'نظم قواعد البيانات',            3, N'CS',   1, 2, N'Dr. Ahmed Hassan • Eng. Dina Fathy'),
    (N'AI402',   N'Neural Networks & Deep Learning',   N'الشبكات العصبية والتعلم العميق', 4, N'AI',   2, 1, N'Dr. Sara Mohamed • Eng. Mostafa Nour'),
    (N'SE201',   N'Object-Oriented Software Design',   N'تصميم البرمجيات كائنية التوجه',  2, N'SE',   1, 2, N'Dr. Mahmoud Khaled • Eng. Sarah Amer'),
    (N'NET305',  N'Distributed Computer Networks',     N'شبكات الحاسب والأنظمة الموزعة',  3, N'IS',   1, 1, N'Dr. Mohamed Ali • Eng. Tariq Adel • Eng. Hana Samy'),
    (N'MATH201', N'Discrete Mathematics & Graph Theory', N'الرياضيات المتقطعة',            2, N'Math', 2, 0, N'Dr. Mona Zaki')
) AS v(code, name_en, name_ar, lvl, dept, lectures, sections, staff)
JOIN cohorts c ON c.year_level = v.lvl AND c.dept = v.dept
WHERE NOT EXISTS (SELECT 1 FROM courses x WHERE x.code = v.code);

-- Rooms
INSERT INTO rooms (name, name_ar, room_type, use_for, location, capacity, tags)
SELECT v.name, v.name_ar, v.room_type, v.use_for, v.location, v.capacity, v.tags
FROM (VALUES
    (N'Lecture Hall A',   N'مدرج أ',         'hall',  'lecture', N'Building A • Ground',     250, N'["Dual Projectors","Mic Array","Wi-Fi"]'),
    (N'Computer Lab 1',   N'معمل حاسب 1',    'lab',   'section', N'Building A • 2nd Floor',   45, N'["RTX 4070","32GB RAM"]'),
    (N'Computer Lab 2',   N'معمل حاسب 2',    'lab',   'section', N'Building A • 2nd Floor',   40, N'["Smart Projector","Linux / Windows"]'),
    (N'Lecture Hall 204', N'قاعة 204',       'hall',  'lecture', N'Building B • 2nd Floor',  120, N'["4K Board","Wireless Mic"]'),
    (N'Classroom 101',    N'قاعة 101',       'class', 'both',    N'Building A • 1st Floor',   60, N'["Laser Projector","Whiteboards"]'),
    (N'AI & Robotics Lab', N'معمل الروبوتات', 'lab',   'section', N'Building B • Ground',      35, N'["Jetson Orin","Motion Capture"]')
) AS v(name, name_ar, room_type, use_for, location, capacity, tags)
WHERE NOT EXISTS (SELECT 1 FROM rooms r WHERE r.name = v.name);

COMMIT TRANSACTION;

GO

-- Source: 005_constraints_publish_mssql.sql
-- Run once, after 001-004, on the same database.
-- Adds:
--   constraint_weights : the soft-rule weights (0-100) of the Constraints page, one set per semester
--   semesters.published_at : when the timetable of the semester was published (NULL = not published)
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'constraint_weights', N'U') IS NULL
    CREATE TABLE constraint_weights (
        semester_id int         NOT NULL REFERENCES semesters (id) ON DELETE CASCADE,
        rule_key    varchar(30) NOT NULL,   -- e.g. w_prof_pref, w_gap_penalty, w_group_days
        weight      smallint    NOT NULL CHECK (weight BETWEEN 0 AND 100),
        PRIMARY KEY (semester_id, rule_key)
    );

IF COL_LENGTH(N'semesters', N'published_at') IS NULL
    ALTER TABLE semesters ADD published_at datetime2(0) NULL;

COMMIT TRANSACTION;

GO

-- Source: 006_accounts_requests_mssql.sql
-- Run once after 001-005 on TimetableHelper.
-- Login accounts and the doctor change request workflow.
USE TimetableHelper;
GO

SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'auth_users', N'U') IS NULL
BEGIN
    CREATE TABLE auth_users (
        id            int IDENTITY(1,1) PRIMARY KEY,
        username      nvarchar(80) NOT NULL UNIQUE,
        password_hash nvarchar(200) NOT NULL,
        role          varchar(10) NOT NULL CHECK (role IN ('admin', 'doctor')),
        doctor_id     int NULL REFERENCES doctors (id) ON DELETE CASCADE,
        is_active     bit NOT NULL CONSTRAINT DF_auth_users_active DEFAULT 1,
        session_version int NOT NULL CONSTRAINT DF_auth_users_session_version DEFAULT 0,
        created_at    datetime2(0) NOT NULL CONSTRAINT DF_auth_users_created DEFAULT SYSDATETIME(),
        CONSTRAINT CK_auth_users_role_doctor CHECK ((role = 'admin' AND doctor_id IS NULL) OR (role = 'doctor' AND doctor_id IS NOT NULL))
    );
END;

IF OBJECT_ID(N'auth_users', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_auth_users_doctor' AND object_id = OBJECT_ID(N'auth_users'))
    CREATE UNIQUE INDEX UX_auth_users_doctor ON auth_users (doctor_id) WHERE doctor_id IS NOT NULL;

IF OBJECT_ID(N'doctor_change_requests', N'U') IS NULL
BEGIN
    CREATE TABLE doctor_change_requests (
        id                 int IDENTITY(1,1) PRIMARY KEY,
        doctor_id          int NOT NULL REFERENCES doctors (id) ON DELETE CASCADE,
        semester_id        int NOT NULL REFERENCES semesters (id),
        session_id         nvarchar(60) NOT NULL,
        requested_day      smallint NOT NULL CHECK (requested_day BETWEEN 0 AND 5),
        requested_slot     smallint NOT NULL CHECK (requested_slot BETWEEN 0 AND 4),
        requested_room_id  int NULL REFERENCES rooms (id),
        reason             nvarchar(1000) NOT NULL,
        status             varchar(10) NOT NULL CONSTRAINT DF_change_requests_status DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        admin_note         nvarchar(1000) NULL,
        reviewed_by        int NULL REFERENCES auth_users (id),
        created_at         datetime2(0) NOT NULL CONSTRAINT DF_change_requests_created DEFAULT SYSDATETIME(),
        reviewed_at        datetime2(0) NULL
    );
END;

IF OBJECT_ID(N'doctor_change_requests', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_change_requests_status_created' AND object_id = OBJECT_ID(N'doctor_change_requests'))
    CREATE INDEX IX_change_requests_status_created ON doctor_change_requests (status, created_at DESC);

IF OBJECT_ID(N'doctor_change_requests', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_change_requests_doctor_created' AND object_id = OBJECT_ID(N'doctor_change_requests'))
    CREATE INDEX IX_change_requests_doctor_created ON doctor_change_requests (doctor_id, created_at DESC);

COMMIT TRANSACTION;
GO

GO

-- Source: 007_course_session_staff_mssql.sql
-- Run once after 001-006 on TimetableHelper.
-- Assign one doctor or teaching assistant to each generated lecture/section session.
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'course_session_staff', N'U') IS NULL
BEGIN
    CREATE TABLE course_session_staff (
        course_code nvarchar(50) NOT NULL,
        session_id  nvarchar(60) NOT NULL,
        doctor_id   int NOT NULL,
        session_kind varchar(10) NOT NULL CHECK (session_kind IN ('lecture', 'section')),
        CONSTRAINT PK_course_session_staff PRIMARY KEY (course_code, session_id),
        CONSTRAINT FK_course_session_staff_course FOREIGN KEY (course_code) REFERENCES courses (code) ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT FK_course_session_staff_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE CASCADE
    );
END;

IF OBJECT_ID(N'course_session_staff', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_course_session_staff_doctor' AND object_id = OBJECT_ID(N'course_session_staff'))
    CREATE INDEX IX_course_session_staff_doctor ON course_session_staff (doctor_id, course_code);

COMMIT TRANSACTION;
GO

GO

-- Source: 008_course_session_rooms_mssql.sql
-- Run after 007 on TimetableHelper. A session may use any of its listed rooms.
USE TimetableHelper;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'course_session_rooms', N'U') IS NULL
BEGIN
    CREATE TABLE course_session_rooms (
        course_code nvarchar(50) NOT NULL REFERENCES courses (code) ON DELETE CASCADE ON UPDATE CASCADE,
        session_id nvarchar(60) NOT NULL,
        room_id int NOT NULL REFERENCES rooms (id),
        CONSTRAINT PK_course_session_rooms PRIMARY KEY (course_code, session_id, room_id)
    );
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'course_session_rooms') AND name = N'IX_course_session_rooms_room')
    CREATE INDEX IX_course_session_rooms_room ON course_session_rooms (room_id);
COMMIT TRANSACTION;
GO

GO

-- Source: 009_admin_doctor_link_mssql.sql
-- Run once, after 001-008, on TimetableHelper.
-- Before: an administrator account could never be linked to a doctor, and a doctor account always had to be.
-- After : a doctor account still needs a doctor, but an administrator account may be linked to one or not.
--         (An administrator who is also a doctor keeps full administrator access.)
-- The rule "one login per doctor" (UX_auth_users_doctor) stays as it is.
USE TimetableHelper;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_auth_users_role_doctor' AND parent_object_id = OBJECT_ID(N'auth_users'))
    ALTER TABLE auth_users DROP CONSTRAINT CK_auth_users_role_doctor;

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_auth_users_doctor_required' AND parent_object_id = OBJECT_ID(N'auth_users'))
    ALTER TABLE auth_users ADD CONSTRAINT CK_auth_users_doctor_required CHECK (role = 'admin' OR doctor_id IS NOT NULL);

COMMIT TRANSACTION;
GO

GO

-- Source: 010_schedule_settings_mssql.sql
USE TimetableHelper;
GO
IF OBJECT_ID(N'dbo.schedule_settings', N'U') IS NULL
  CREATE TABLE dbo.schedule_settings (
    id int NOT NULL PRIMARY KEY CHECK (id = 1),
    config nvarchar(max) NOT NULL CHECK (ISJSON(config) = 1)
  );
GO

GO

-- Source: 011_expand_periods_mssql.sql
USE TimetableHelper;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @sql nvarchar(max) = N'';
SELECT @sql += N'ALTER TABLE dbo.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';'
FROM sys.check_constraints
WHERE (parent_object_id = OBJECT_ID(N'dbo.session_placements') AND definition LIKE '%slot_idx%')
   OR (parent_object_id = OBJECT_ID(N'dbo.doctor_change_requests') AND definition LIKE '%requested_slot%')
   OR (parent_object_id = OBJECT_ID(N'dbo.time_slots') AND definition LIKE '%period%');
EXEC sp_executesql @sql;
ALTER TABLE dbo.time_slots ADD CONSTRAINT CK_time_slots_period_range CHECK (period BETWEEN 1 AND 12);
IF OBJECT_ID(N'dbo.session_placements', N'U') IS NOT NULL
  ALTER TABLE dbo.session_placements ADD CONSTRAINT CK_placements_slot_range CHECK (slot_idx BETWEEN 0 AND 11);
IF OBJECT_ID(N'dbo.doctor_change_requests', N'U') IS NOT NULL
  ALTER TABLE dbo.doctor_change_requests ADD CONSTRAINT CK_requests_slot_range CHECK (requested_slot BETWEEN 0 AND 11);
INSERT INTO dbo.time_slots (day, period, start_time)
SELECT d.day, p.period, CAST('00:00' AS time)
FROM (VALUES (1),(2),(3),(4),(5),(6)) d(day)
CROSS JOIN (VALUES (7),(8),(9),(10),(11),(12)) p(period)
WHERE NOT EXISTS (SELECT 1 FROM dbo.time_slots t WHERE t.day=d.day AND t.period=p.period);
COMMIT TRANSACTION;
GO

GO

-- Source: 012_departments_mssql.sql
USE TimetableHelper;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.departments', N'U') IS NULL
  CREATE TABLE dbo.departments (
    code nvarchar(100) NOT NULL PRIMARY KEY,
    name_en nvarchar(200) NOT NULL,
    name_ar nvarchar(200) NOT NULL
  );
INSERT INTO dbo.departments (code, name_en, name_ar)
SELECT DISTINCT c.dept, c.dept, c.dept FROM dbo.cohorts c
WHERE NOT EXISTS (SELECT 1 FROM dbo.departments d WHERE d.code = c.dept);
INSERT INTO dbo.departments (code, name_en, name_ar)
SELECT DISTINCT d.department, d.department, d.department FROM dbo.doctors d
WHERE NOT EXISTS (SELECT 1 FROM dbo.departments x WHERE x.code = d.department);
COMMIT TRANSACTION;
GO

GO

-- Source: 013_academic_titles_mssql.sql
USE TimetableHelper;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.academic_titles', N'U') IS NULL
  CREATE TABLE dbo.academic_titles (
    code nvarchar(50) NOT NULL PRIMARY KEY,
    name_en nvarchar(100) NOT NULL,
    name_ar nvarchar(100) NOT NULL,
    can_lecture bit NOT NULL,
    can_section bit NOT NULL
  );
INSERT INTO dbo.academic_titles (code, name_en, name_ar, can_lecture, can_section)
SELECT v.code, v.code, v.ar, v.lecture, v.section
FROM (VALUES
  (N'Professor', NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584), 1, 0),
  (N'Assoc. Professor', NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584) + NCHAR(32) + NCHAR(1605) + NCHAR(1588) + NCHAR(1575) + NCHAR(1585) + NCHAR(1603), 1, 0),
  (N'Assist. Professor', NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584) + NCHAR(32) + NCHAR(1605) + NCHAR(1587) + NCHAR(1575) + NCHAR(1593) + NCHAR(1583), 1, 1),
  (N'Lecturer', NCHAR(1605) + NCHAR(1581) + NCHAR(1575) + NCHAR(1590) + NCHAR(1585), 1, 1),
  (N'Teaching Assistant', NCHAR(1605) + NCHAR(1593) + NCHAR(1610) + NCHAR(1583), 0, 1)
) v(code, ar, lecture, section)
WHERE NOT EXISTS (SELECT 1 FROM dbo.academic_titles t WHERE t.code = v.code);
INSERT INTO dbo.academic_titles (code, name_en, name_ar, can_lecture, can_section)
SELECT DISTINCT d.title, d.title, d.title, 1, 1 FROM dbo.doctors d
WHERE NOT EXISTS (SELECT 1 FROM dbo.academic_titles t WHERE t.code = d.title);
COMMIT TRANSACTION;
GO

GO

-- Source: 014_fix_academic_titles_ar_mssql.sql
-- Repair Arabic text imported with an incorrect SQL client code page.
USE TimetableHelper;
GO
UPDATE dbo.academic_titles SET name_ar = CASE code
    WHEN N'Professor' THEN NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584)
    WHEN N'Assoc. Professor' THEN NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584) + NCHAR(32) + NCHAR(1605) + NCHAR(1588) + NCHAR(1575) + NCHAR(1585) + NCHAR(1603)
    WHEN N'Assist. Professor' THEN NCHAR(1571) + NCHAR(1587) + NCHAR(1578) + NCHAR(1575) + NCHAR(1584) + NCHAR(32) + NCHAR(1605) + NCHAR(1587) + NCHAR(1575) + NCHAR(1593) + NCHAR(1583)
    WHEN N'Lecturer' THEN NCHAR(1605) + NCHAR(1581) + NCHAR(1575) + NCHAR(1590) + NCHAR(1585)
    WHEN N'Teaching Assistant' THEN NCHAR(1605) + NCHAR(1593) + NCHAR(1610) + NCHAR(1583)
    ELSE name_ar END
WHERE code IN (N'Professor', N'Assoc. Professor', N'Assist. Professor', N'Lecturer', N'Teaching Assistant')
  AND (name_ar LIKE N'%' + NCHAR(216) + N'%' OR name_ar LIKE N'%' + NCHAR(217) + N'%');
GO

GO
