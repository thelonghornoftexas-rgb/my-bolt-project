-- Update the 4 seeded candidates to high-school student council names
-- so the live tally reads like a high school election.
UPDATE candidates
SET name = new_name, description = new_desc
FROM (VALUES
  ('Jane Doe',      'Maya Thompson',   'Focused on cafeteria reform and longer lunch periods.'),
  ('John Smith',    'Jordan Brooks',   'Bringing back school spirit and better pep rallies.'),
  ('Alex Rivera',   'Aisha Patel',     'Championing mental health resources and peer tutoring.'),
  ('Taylor Vance',  'Diego Ramirez',   'Fighting for more club funding and after-school programs.')
) AS v(old_name, new_name, new_desc)
WHERE candidates.name = v.old_name;

UPDATE ballot_candidates
SET candidate_name = new_name,
    contest_name = 'Student Council President',
    description = new_desc
FROM (VALUES
  ('Jane Doe',      'Maya Thompson',   'Focused on cafeteria reform and longer lunch periods.'),
  ('John Smith',    'Jordan Brooks',   'Bringing back school spirit and better pep rallies.'),
  ('Alex Rivera',   'Aisha Patel',     'Championing mental health resources and peer tutoring.'),
  ('Taylor Vance',  'Diego Ramirez',   'Fighting for more club funding and after-school programs.')
) AS v(old_name, new_name, new_desc)
WHERE ballot_candidates.candidate_name = v.old_name;
