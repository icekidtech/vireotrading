-- Fills the admin dashboard's live feed with what already happened in the last 30 days, from the records that exist anyway, so it
-- does not start empty. Only the kinds that can be told for certain from those records: sign-ups, confirmed emails, chat messages,
-- feedback, contact messages and survey answers. (Sign-ins were not recorded before the feed existed.) Nothing is added twice: a
-- line is skipped when the feed already has the same thing for the same person within 5 seconds.
INSERT INTO activity_events (user_id, kind, created_at)
SELECT s.id, 'signed_up', s.created_at FROM users s
WHERE s.created_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'signed_up' AND e.user_id = s.id);
--> statement-breakpoint
INSERT INTO activity_events (user_id, kind, created_at)
SELECT s.id, 'confirmed_email', s.email_verified_at FROM users s
WHERE s.email_verified_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'confirmed_email' AND e.user_id = s.id);
--> statement-breakpoint
INSERT INTO activity_events (user_id, kind, created_at)
SELECT s.user_id, 'sent_chat', s.created_at FROM support_messages s
WHERE NOT s.from_team AND s.created_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'sent_chat' AND e.user_id = s.user_id AND abs(extract(epoch FROM e.created_at - s.created_at)) < 5);
--> statement-breakpoint
INSERT INTO activity_events (user_id, kind, created_at)
SELECT s.user_id, 'sent_feedback', s.created_at FROM feedback s
WHERE s.created_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'sent_feedback' AND e.user_id = s.user_id AND abs(extract(epoch FROM e.created_at - s.created_at)) < 5);
--> statement-breakpoint
INSERT INTO activity_events (user_id, kind, created_at)
SELECT NULL, 'sent_contact', s.created_at FROM contact_messages s
WHERE s.created_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'sent_contact' AND abs(extract(epoch FROM e.created_at - s.created_at)) < 5);
--> statement-breakpoint
INSERT INTO activity_events (user_id, kind, created_at)
SELECT NULL, 'took_survey', s.created_at FROM survey_responses s
WHERE s.created_at >= now() - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.kind = 'took_survey' AND abs(extract(epoch FROM e.created_at - s.created_at)) < 5);
