-- Run after Database.sql (or the existing migrations) and the catalog import.
-- Creates fourth-year CS, IS and IT cohorts and links courses without a cohort.
-- Existing links and cohort sizes are preserved.
-- New cohorts use temporary student counts. Replace them with actual counts.
USE TimetableHelper;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

;WITH needed AS (
    SELECT year_level, department
    FROM dbo.courses
    WHERE cohort_id IS NULL
      AND year_level BETWEEN 1 AND 7
      AND NULLIF(LTRIM(RTRIM(department)), N'') IS NOT NULL
    UNION SELECT 4, N'CS'
    UNION SELECT 4, N'IS'
    UNION SELECT 4, N'IT'
), sizes AS (
    SELECT n.year_level, n.department,
           ISNULL(MAX(TRY_CONVERT(int, SUBSTRING(s.session_id,
               CHARINDEX('-G', s.session_id) + 2, 10))), 1) AS groups_found
    FROM needed n
    LEFT JOIN dbo.courses c
      ON c.year_level = n.year_level AND c.department = n.department
    LEFT JOIN dbo.course_session_staff s
      ON s.course_code = c.code AND s.session_kind = 'section'
     AND CHARINDEX('-G', s.session_id) > 0
    GROUP BY n.year_level, n.department
)
INSERT INTO dbo.cohorts (year_level, dept, students, group_count)
SELECT year_level, department,
       CASE WHEN groups_found BETWEEN 1 AND 30 THEN groups_found ELSE 1 END,
       CASE WHEN groups_found BETWEEN 1 AND 30 THEN groups_found ELSE 1 END
FROM sizes x
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.cohorts h
    WHERE h.year_level = x.year_level AND h.dept = x.department
);

UPDATE c SET cohort_id = h.id
FROM dbo.courses c
JOIN dbo.cohorts h ON h.year_level = c.year_level AND h.dept = c.department
WHERE c.cohort_id IS NULL;

COMMIT TRANSACTION;
GO

-- Review counts and any courses still missing a cohort.
SELECT h.year_level, h.dept, h.students, h.group_count, COUNT(c.code) AS courses
FROM dbo.cohorts h LEFT JOIN dbo.courses c ON c.cohort_id = h.id
GROUP BY h.year_level, h.dept, h.students, h.group_count
ORDER BY h.year_level, h.dept;

SELECT code, name_ar, year_level, department
FROM dbo.courses WHERE cohort_id IS NULL;
