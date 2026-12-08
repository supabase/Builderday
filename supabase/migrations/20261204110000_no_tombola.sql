-- The tombola is gone from the stage: its scenes leave every deck. The wall and the desk already skip any left behind.
delete from public.scenes where kind = 'tombola';
