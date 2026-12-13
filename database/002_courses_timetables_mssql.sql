-- Run once, after availability_mssql.sql, on the same database.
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
