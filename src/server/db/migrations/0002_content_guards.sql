CREATE OR REPLACE FUNCTION content_revisions_freeze() RETURNS trigger AS $$
BEGIN
  IF OLD.status <> 'draft' AND NEW.snapshot IS DISTINCT FROM OLD.snapshot THEN
    RAISE EXCEPTION 'content revision % is %, its snapshot cannot change', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER content_revisions_freeze
  BEFORE UPDATE ON content_revisions
  FOR EACH ROW EXECUTE FUNCTION content_revisions_freeze();
