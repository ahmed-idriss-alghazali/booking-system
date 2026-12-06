-- CLASSROOM BOOKING SYSTEM - OPTIONAL SUPABASE SCHEMA
-- NOTE: The app ships with a simple JSON-file store (src/lib/db.js).
-- This schema is an optional reference if you want to migrate to Supabase.

-- 1. Create the rooms table
CREATE TABLE rooms (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  description TEXT
);

-- 2. Create the bookings table
CREATE TYPE booking_status AS ENUM ('pending', 'accepted', 'rejected');

CREATE TABLE bookings (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  purpose TEXT NOT NULL,
  attendees INTEGER NOT NULL,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status booking_status DEFAULT 'pending',
  rejection_reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc', now())
);

-- 3. Seed Initial Rooms
INSERT INTO rooms (name, capacity, description) VALUES
('Classroom 1', 45, 'Large space perfect for standard workshops and seminars.'),
('Classroom 2', 45, 'Large space perfect for standard workshops and seminars.'),
('Computer Lab', 25, 'Equipped with individual workstations for technical training.'),
('Workshop Room', 25, 'Interactive space designed for practical workshops.'),
('Meeting Room', 8, 'Intimate space for small group discussions and focus sessions.');

-- 4. Create conflict prevention function and trigger
CREATE OR REPLACE FUNCTION check_booking_overlap()
RETURNS TRIGGER AS $$
DECLARE
  overlap_count INTEGER;
BEGIN
  -- Check for overlaps ONLY for accepted bookings
  SELECT COUNT(*) INTO overlap_count
  FROM bookings
  WHERE room_id = NEW.room_id
    AND date = NEW.date
    AND status = 'accepted'
    AND id != NEW.id -- ignore itself when updating
    AND (
      (NEW.start_time >= start_time AND NEW.start_time < end_time) OR
      (NEW.end_time > start_time AND NEW.end_time <= end_time) OR
      (NEW.start_time <= start_time AND NEW.end_time >= end_time)
    );

  IF overlap_count > 0 THEN
    RAISE EXCEPTION 'Room is already booked for this time slot';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER prevent_double_booking
BEFORE INSERT OR UPDATE OF start_time, end_time, date, status ON bookings
FOR EACH ROW
WHEN (NEW.status = 'accepted')
EXECUTE FUNCTION check_booking_overlap();
