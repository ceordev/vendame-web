-- Allow existing private chat payment proofs (/v1/private/chat/...) to be
-- attached as initial evidence when a buyer opens a dispute on a cancelled
-- purchase request that already had a payment recorded.
ALTER TABLE public.dispute_evidence
  DROP CONSTRAINT IF EXISTS dispute_evidence_image_url_check;

ALTER TABLE public.dispute_evidence
  ADD CONSTRAINT dispute_evidence_image_url_check
  CHECK (
    image_url LIKE 'https://media.vendame.app/v1/private/claims/%'
    OR image_url LIKE 'https://media.vendame.app/v1/private/chat/%'
  );
