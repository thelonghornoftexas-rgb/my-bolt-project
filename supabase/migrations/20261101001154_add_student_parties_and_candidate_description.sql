ALTER TYPE political_party ADD VALUE IF NOT EXISTS 'Progressivists';
ALTER TYPE political_party ADD VALUE IF NOT EXISTS 'Inclusivists';
ALTER TYPE political_party ADD VALUE IF NOT EXISTS 'Pragmatists';
ALTER TYPE political_party ADD VALUE IF NOT EXISTS 'Innovators';

ALTER TABLE ballot_candidates ADD COLUMN IF NOT EXISTS description text;
