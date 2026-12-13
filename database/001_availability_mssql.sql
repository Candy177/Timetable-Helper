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
