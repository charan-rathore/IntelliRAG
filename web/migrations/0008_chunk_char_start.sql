-- Where a chunk begins in its document body, in UTF-16 code units of the
-- normalised body (the same space the reader measures a selection in), so an
-- answer citation can open the passage it was drawn from. Null on chunks
-- indexed before this column existed: those citations refuse rather than guess.
alter table chunks add column if not exists char_start integer;
