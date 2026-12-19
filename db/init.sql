CREATE TABLE users(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('student','faculty','admin')));
CREATE TABLE courses(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, seats INT NOT NULL);
CREATE TABLE enrollments(id SERIAL PRIMARY KEY, student_id INT NOT NULL, course_id INT NOT NULL REFERENCES courses(id), UNIQUE(student_id,course_id));
CREATE TABLE attendance(id SERIAL PRIMARY KEY, course_id INT NOT NULL, student_id INT NOT NULL, present BOOLEAN NOT NULL, day DATE DEFAULT CURRENT_DATE);
CREATE TABLE assignments(id SERIAL PRIMARY KEY, course_id INT, title TEXT NOT NULL, description TEXT, deadline TIMESTAMP, created_by INT);
CREATE TABLE submissions(id SERIAL PRIMARY KEY, assignment_id INT NOT NULL REFERENCES assignments(id), student_id INT NOT NULL, content TEXT, grade NUMERIC, published BOOLEAN DEFAULT FALSE, submitted_at TIMESTAMP DEFAULT now(), UNIQUE(assignment_id,student_id));
CREATE TABLE announcements(id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT, created_at TIMESTAMP DEFAULT now());
CREATE TABLE notifications(id SERIAL PRIMARY KEY, user_id INT NOT NULL, message TEXT NOT NULL, created_at TIMESTAMP DEFAULT now());
