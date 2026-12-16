ALTER TABLE public.roster_notes
DROP CONSTRAINT IF EXISTS roster_notes_note_type_check;

ALTER TABLE public.roster_notes
ADD CONSTRAINT roster_notes_note_type_check
CHECK (
  note_type IN (
    'newcomer',
    'off_map',
    'multiple_accounts',
    'temporary_inactivity',
    'general'
  )
);